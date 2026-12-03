import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { sendNotification, setVapidDetails } from 'web-push';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const CALENDAR_ID = 'julol-2026';

const ALLOWED_UIDS = new Set<string>([
  '5JjzD1JSsUgm1n8eTtnddVNwV6o1',
  'EMN2zWXa1lfLvLb5iEBhLHqTmfH3',
  'AFNZzoVlW2QLYlMG6P7CSOvyC7B3',
  'E40cfEwuIfebmZRhlLA0LpCq9Gl2',
  'lhunVK0FapdpwQRRrSSDTLCV0Il1',
  'J5DtURz7G4hjd9cfTI9rmgbHURB3',
  '99G5e4oqkUUEJ9Wiq7sa3Xy4aUA3',
]);

const TESTER_DISPLAY_NAMES: Record<string, string> = {
  emil: 'Emil',
  gustav: 'Gustav',
  hanna: 'Hanna',
  ingrid: 'Ingrid',
  isak: 'Isak',
  louise: 'Louise',
  ludwig: 'Ludwig',
};

// Explicit allowlist of trusted Web Push delivery service hosts (SSRF protection)
const ALLOWED_PUSH_HOST_SUFFIXES = [
  '.push.apple.com',
  'fcm.googleapis.com',
  'fcm.google.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  '.push.services.mozilla.com',
  '.notify.windows.com',
  '.webpush.opera.com',
];

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status?: (code: number) => VercelResponse;
  json?: (data: unknown) => void;
}

interface StoredSubscription {
  docName: string;
  uid: string;
  testerId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

function sendJson(res: VercelResponse, statusCode: number, payload: Record<string, unknown>) {
  const statusRes = typeof res.status === 'function' ? res.status(statusCode) : res;
  if (typeof statusRes.json === 'function') {
    statusRes.json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function isAllowedPushEndpoint(rawEndpoint: string): boolean {
  if (typeof rawEndpoint !== 'string' || rawEndpoint.length < 10 || rawEndpoint.length > 2048) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(rawEndpoint);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase();
  // Reject IP literals, localhost, and empty hostnames
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(':')
  ) {
    return false;
  }

  return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) =>
    suffix.startsWith('.') ? host.endsWith(suffix) : host === suffix
  );
}

async function parseJsonBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes <= 16_384) {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = raw ? JSON.parse(raw) : {};
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

async function verifyFirebaseIdToken(idToken: string): Promise<{ uid: string; email: string }> {
  const projectId = firebaseConfig.projectId;
  const { payload } = await jwtVerify(idToken, FIREBASE_JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
  });

  const uid = typeof payload.sub === 'string' ? payload.sub : '';
  const email = typeof payload.email === 'string' ? payload.email : '';

  if (!uid || !ALLOWED_UIDS.has(uid)) {
    throw new Error('Unauthorized member');
  }

  return { uid, email };
}

function getDisplayNameFromEmail(email: string): string {
  const localPart = email.split('@')[0]?.trim().toLowerCase() || '';
  if (localPart && TESTER_DISPLAY_NAMES[localPart]) {
    return TESTER_DISPLAY_NAMES[localPart];
  }
  return 'Någon i gruppen';
}

interface FirestoreFieldValue {
  stringValue?: string;
}

interface FirestoreQueryResultItem {
  document?: {
    name?: string;
    fields?: Record<string, FirestoreFieldValue>;
  };
}

async function fetchCalendarSubscriptions(idToken: string): Promise<StoredSubscription[]> {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'pushSubscriptions' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'calendarId' },
            op: 'EQUAL',
            value: { stringValue: CALENDAR_ID },
          },
        },
        limit: 100,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Firestore query failed with status ${response.status}`);
  }

  const rows = (await response.json()) as FirestoreQueryResultItem[];
  const subscriptions: StoredSubscription[] = [];

  for (const row of rows) {
    const doc = row.document;
    const fields = doc?.fields;
    if (!doc?.name || !fields) continue;

    const uid = fields.uid?.stringValue || '';
    const testerId = fields.testerId?.stringValue || '';
    const endpoint = fields.endpoint?.stringValue || '';
    const p256dh = fields.p256dh?.stringValue || '';
    const auth = fields.auth?.stringValue || '';

    if (uid && endpoint && p256dh && auth && isAllowedPushEndpoint(endpoint)) {
      subscriptions.push({
        docName: doc.name,
        uid,
        testerId,
        endpoint,
        p256dh,
        auth,
      });
    }
  }

  return subscriptions;
}

async function deleteOwnExpiredSubscription(docName: string, idToken: string): Promise<void> {
  // docName format from Firestore REST API: projects/{p}/databases/{d}/documents/pushSubscriptions/{id}
  if (!/^projects\/[^/]+\/databases\/[^/]+\/documents\/pushSubscriptions\/[a-zA-Z0-9_-]+$/.test(docName)) {
    return;
  }
  const url = `https://firestore.googleapis.com/v1/${docName}`;
  await fetch(url, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  }).catch(() => {});
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const vapidPublicKey = (process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY || '').trim();
  const vapidPrivateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const vapidSubject = (process.env.VAPID_SUBJECT || 'mailto:julolskalendern@example.com').trim();

  if (!vapidPublicKey || !vapidPrivateKey) {
    return sendJson(res, 503, {
      error: 'Pushnotiser är inte konfigurerade på servern ännu (VAPID-nycklar saknas).',
    });
  }

  const authHeader = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match?.[1]) {
    return sendJson(res, 401, { error: 'Missing Authorization Bearer token' });
  }
  const idToken = match[1].trim();

  let caller: { uid: string; email: string };
  try {
    caller = await verifyFirebaseIdToken(idToken);
  } catch {
    return sendJson(res, 401, { error: 'Invalid or unauthorized Firebase token' });
  }

  const body = await parseJsonBody(req);
  const mode = body.mode === 'test' ? 'test' : 'rating';
  const rawDay = typeof body.day === 'number' ? body.day : Number(body.day);
  const day = Number.isInteger(rawDay) && rawDay >= 1 && rawDay <= 24 ? rawDay : null;

  if (mode === 'rating' && day === null) {
    return sendJson(res, 400, { error: 'Invalid day (must be integer 1–24)' });
  }

  setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  let allSubscriptions: StoredSubscription[];
  try {
    allSubscriptions = await fetchCalendarSubscriptions(idToken);
  } catch (err) {
    console.error('Failed to fetch push subscriptions:', err instanceof Error ? err.message : err);
    return sendJson(res, 502, { error: 'Could not load push subscriptions' });
  }

  const targets =
    mode === 'test'
      ? allSubscriptions.filter((sub) => sub.uid === caller.uid)
      : allSubscriptions.filter((sub) => sub.uid !== caller.uid);

  const testerName = getDisplayNameFromEmail(caller.email);
  const targetDay = day ?? 1;

  if (targets.length === 0) {
    console.info(
      `[push] mode=${mode} by=${testerName} day=${targetDay} targets=0 sent=0 failed=0 expired=0`
    );
    return sendJson(res, 200, { sent: 0, failed: 0, expired: 0, totalTargets: 0 });
  }

  const notificationPayload =
    mode === 'test'
      ? JSON.stringify({
          title: 'Julölskalendern · Testnotis',
          body: `Pushnotiser fungerar på den här enheten, ${testerName}!`,
          day: targetDay,
          url: `/?day=${targetDay}`,
          tag: 'julol-test',
        })
      : JSON.stringify({
          title: `Julölskalendern · Lucka ${targetDay}`,
          body: `${testerName} har precis betygsatt lucka ${targetDay}! Öppna för att sätta ditt betyg.`,
          day: targetDay,
          url: `/?day=${targetDay}`,
          tag: `julol-day-${targetDay}`,
        });

  let sent = 0;
  let failed = 0;
  let expired = 0;

  await Promise.allSettled(
    targets.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          notificationPayload,
          { TTL: 60 * 60 * 12 }
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          expired += 1;
          if (sub.uid === caller.uid) {
            await deleteOwnExpiredSubscription(sub.docName, idToken);
          }
        } else {
          failed += 1;
          console.error(
            `[push] delivery failed status=${statusCode || 'unknown'}`,
            err instanceof Error ? err.message : ''
          );
        }
      }
    })
  );

  console.info(
    `[push] mode=${mode} by=${testerName} day=${targetDay} targets=${targets.length} sent=${sent} failed=${failed} expired=${expired}`
  );

  return sendJson(res, 200, {
    sent,
    failed,
    expired,
    totalTargets: targets.length,
  });
}
