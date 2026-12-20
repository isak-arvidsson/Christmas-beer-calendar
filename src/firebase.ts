import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { CalendarRatings, CalendarReplies, RatingReply, TesterId, UserRating } from './types.ts';

const CALENDAR_ID = 'julol-2026';
const VALID_TESTER_IDS: TesterId[] = ['emil', 'gustav', 'hanna', 'ingrid', 'isak', 'louise', 'ludwig'];
export const AUTH_EMAIL_DOMAIN = 'julol.local';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate connection to Firestore on boot
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function isValidTesterId(id: string): id is TesterId {
  return VALID_TESTER_IDS.includes(id as TesterId);
}

export function resolveLoginEmail(usernameOrEmail: string): string {
  const trimmed = usernameOrEmail.trim().toLowerCase();
  if (trimmed.includes('@')) {
    return trimmed;
  }
  return `${trimmed}@${AUTH_EMAIL_DOMAIN}`;
}

export function inferTesterIdFromEmail(email: string | null | undefined): TesterId | null {
  if (!email) return null;
  const localPart = email.split('@')[0]?.trim().toLowerCase();
  if (localPart && isValidTesterId(localPart)) {
    return localPart;
  }
  return null;
}

export function formatDisplayUsername(
  email: string | null | undefined,
  displayName?: string | null
): string {
  if (email && email.toLowerCase().endsWith(`@${AUTH_EMAIL_DOMAIN}`)) {
    const raw = email.split('@')[0] || '';
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : 'Inloggad';
  }
  return email || displayName || 'Inloggad';
}

export async function signInWithUsernameAndPassword(
  usernameOrEmail: string,
  password: string
): Promise<User> {
  const email = resolveLoginEmail(usernameOrEmail);
  const result = await signInWithEmailAndPassword(auth, email, password);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeToAuth(callback: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

/**
 * Subscribe to the shared calendar ratings in real time.
 * Only call when authenticated.
 */
export function subscribeToRatings(
  onData: (ratings: CalendarRatings) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const pathForList = 'ratings';
  const q = query(collection(db, pathForList), where('calendarId', '==', CALENDAR_ID));

  return onSnapshot(
    q,
    (snapshot) => {
      const next: CalendarRatings = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const day = typeof data.day === 'number' ? data.day : NaN;
        const testerId = typeof data.testerId === 'string' ? data.testerId : '';
        if (day >= 1 && day <= 24 && isValidTesterId(testerId) && typeof data.score === 'number') {
          if (!next[day]) {
            next[day] = {};
          }
          const updatedAtIso =
            data.updatedAt instanceof Timestamp
              ? data.updatedAt.toDate().toISOString()
              : new Date().toISOString();

          next[day][testerId] = {
            score: Math.round(data.score * 10) / 10,
            notes: typeof data.notes === 'string' ? data.notes.trim() : '',
            flavorTags: Array.isArray(data.flavorTags)
              ? data.flavorTags.filter((t): t is string => typeof t === 'string')
              : [],
            hasImage: data.hasImage === true,
            ratedAt: updatedAtIso,
            updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : undefined,
          };
        }
      });
      onData(next);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, pathForList);
      } catch (wrappedErr) {
        onError(wrappedErr instanceof Error ? wrappedErr : new Error(String(wrappedErr)));
      }
    }
  );
}

/**
 * Subscribe to threaded replies for the shared calendar in real time.
 * Single-field equality filter avoids composite index requirements.
 */
export function subscribeToRatingReplies(
  onData: (replies: CalendarReplies) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const pathForList = 'ratingReplies';
  const q = query(
    collection(db, pathForList),
    where('calendarId', '==', CALENDAR_ID),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const next: CalendarReplies = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const day = typeof data.day === 'number' ? data.day : NaN;
        const targetTesterId = typeof data.targetTesterId === 'string' ? data.targetTesterId : '';
        const authorTesterId = typeof data.authorTesterId === 'string' ? data.authorTesterId : '';
        const authorUid = typeof data.authorUid === 'string' ? data.authorUid : '';
        const text = typeof data.text === 'string' ? data.text.trim() : '';

        if (
          day >= 1 &&
          day <= 24 &&
          isValidTesterId(targetTesterId) &&
          isValidTesterId(authorTesterId) &&
          authorUid &&
          text.length > 0
        ) {
          if (!next[day]) {
            next[day] = {};
          }
          if (!next[day][targetTesterId]) {
            next[day][targetTesterId] = [];
          }
          const createdDate =
            data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date();
          const reply: RatingReply = {
            id: docSnap.id,
            day,
            targetTesterId,
            authorTesterId,
            authorUid,
            text,
            createdAt: createdDate.toISOString(),
            createdAtMs: createdDate.getTime(),
          };
          next[day][targetTesterId]!.push(reply);
        }
      });

      // Sort each thread chronologically (oldest first)
      for (const dayKey of Object.keys(next)) {
        const dayThreads = next[Number(dayKey)];
        if (!dayThreads) continue;
        for (const testerKey of Object.keys(dayThreads) as TesterId[]) {
          dayThreads[testerKey]?.sort(
            (a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id)
          );
        }
      }

      onData(next);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, pathForList);
      } catch (wrappedErr) {
        onError(wrappedErr instanceof Error ? wrappedErr : new Error(String(wrappedErr)));
      }
    }
  );
}

/**
 * Post a threaded reply on a tester's rating/comment for a given day.
 */
export async function addRatingReplyToFirestore(
  day: number,
  targetTesterId: TesterId,
  authorTesterId: TesterId,
  authorUid: string,
  text: string
): Promise<string> {
  const safeDay = Math.min(24, Math.max(1, Math.round(day)));
  if (!isValidTesterId(targetTesterId)) {
    throw new Error(`Invalid target tester ID: ${targetTesterId}`);
  }
  if (!isValidTesterId(authorTesterId)) {
    throw new Error(`Invalid author tester ID: ${authorTesterId}`);
  }
  const safeText = text.trim().slice(0, 500);
  if (safeText.length === 0) {
    throw new Error('Svaret kan inte vara tomt.');
  }

  const pathForCreate = 'ratingReplies';
  try {
    const docRef = await addDoc(collection(db, pathForCreate), {
      calendarId: CALENDAR_ID,
      day: safeDay,
      targetTesterId,
      authorTesterId,
      authorUid,
      text: safeText,
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, pathForCreate);
  }
}

/**
 * Delete a threaded reply authored by the current signed-in user.
 */
export async function deleteRatingReplyFromFirestore(replyId: string): Promise<void> {
  const safeReplyId = replyId.trim();
  if (!safeReplyId || !/^[a-zA-Z0-9_-]{1,128}$/.test(safeReplyId)) {
    throw new Error('Invalid reply ID');
  }

  const docRef = doc(db, 'ratingReplies', safeReplyId);
  const pathForDelete = `ratingReplies/${safeReplyId}`;

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) return;
    if (existingSnap.data()?.authorUid === auth.currentUser?.uid) {
      await deleteDoc(docRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, pathForDelete);
  }
}

/**
 * Persist a single tester's rating for a given day to Firestore.
 * Returns { created: true } only when a brand-new rating document is created.
 * Enforces payload boundaries matching firebase-blueprint.json & firestore.rules.
 */
export async function saveRatingToFirestore(
  day: number,
  testerId: TesterId,
  rating: UserRating,
  uid: string
): Promise<{ created: boolean }> {
  const safeDay = Math.min(24, Math.max(1, Math.round(day)));
  if (!isValidTesterId(testerId)) {
    throw new Error(`Invalid tester ID: ${testerId}`);
  }

  const docId = `day_${safeDay}_${testerId}`;
  const docRef = doc(db, 'ratings', docId);
  const pathForWrite = `ratings/${docId}`;

  const safeScore = Math.min(10, Math.max(0, Math.round(rating.score * 10) / 10));
  const safeNotes = (rating.notes || '').trim().slice(0, 1000);
  const safeTags = (rating.flavorTags || [])
    .filter((t): t is string => typeof t === 'string' && t.length > 0)
    .slice(0, 20)
    .map((t) => t.slice(0, 64));
  const safeHasImage = rating.hasImage === true;

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        score: safeScore,
        notes: safeNotes,
        flavorTags: safeTags,
        hasImage: safeHasImage,
        updatedByUid: uid,
        updatedAt: serverTimestamp(),
      });
      return { created: false };
    } else {
      await setDoc(docRef, {
        calendarId: CALENDAR_ID,
        day: safeDay,
        testerId,
        score: safeScore,
        notes: safeNotes,
        flavorTags: safeTags,
        hasImage: safeHasImage,
        updatedByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { created: true };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pathForWrite);
  }
}

const VALID_IMAGE_DATA_URL_REGEX = /^data:image\/(jpeg|png|webp);base64,.+/;
const MAX_IMAGE_DATA_URL_LENGTH = 450000;

/**
 * Load a rating's attached photo on demand from /ratingImages/{day}_{testerId}.
 */
export async function loadRatingImageFromFirestore(
  day: number,
  testerId: TesterId
): Promise<string | null> {
  const safeDay = Math.min(24, Math.max(1, Math.round(day)));
  if (!isValidTesterId(testerId)) {
    throw new Error(`Invalid tester ID: ${testerId}`);
  }

  const docId = `day_${safeDay}_${testerId}`;
  const pathForGet = `ratingImages/${docId}`;

  try {
    const snap = await getDoc(doc(db, 'ratingImages', docId));
    if (!snap.exists()) return null;
    const raw = snap.data()?.imageDataUrl;
    if (typeof raw === 'string' && VALID_IMAGE_DATA_URL_REGEX.test(raw)) {
      return raw;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, pathForGet);
  }
}

/**
 * Save or replace a compressed photo attachment for a rating in /ratingImages/{day}_{testerId}.
 */
export async function saveRatingImageToFirestore(
  day: number,
  testerId: TesterId,
  imageDataUrl: string,
  uid: string
): Promise<void> {
  const safeDay = Math.min(24, Math.max(1, Math.round(day)));
  if (!isValidTesterId(testerId)) {
    throw new Error(`Invalid tester ID: ${testerId}`);
  }
  const safeDataUrl = imageDataUrl.trim();
  if (
    safeDataUrl.length < 30 ||
    safeDataUrl.length > MAX_IMAGE_DATA_URL_LENGTH ||
    !VALID_IMAGE_DATA_URL_REGEX.test(safeDataUrl)
  ) {
    throw new Error('Ogiltigt bildformat eller för stor bild.');
  }

  const docId = `day_${safeDay}_${testerId}`;
  const docRef = doc(db, 'ratingImages', docId);
  const pathForWrite = `ratingImages/${docId}`;

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        imageDataUrl: safeDataUrl,
        updatedByUid: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        calendarId: CALENDAR_ID,
        day: safeDay,
        testerId,
        imageDataUrl: safeDataUrl,
        updatedByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pathForWrite);
  }
}

/**
 * Delete a rating's attached photo from /ratingImages/{day}_{testerId} if it exists.
 */
export async function deleteRatingImageFromFirestore(
  day: number,
  testerId: TesterId
): Promise<void> {
  const safeDay = Math.min(24, Math.max(1, Math.round(day)));
  if (!isValidTesterId(testerId)) {
    throw new Error(`Invalid tester ID: ${testerId}`);
  }

  const docId = `day_${safeDay}_${testerId}`;
  const docRef = doc(db, 'ratingImages', docId);
  const pathForDelete = `ratingImages/${docId}`;

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) return;
    if (existingSnap.data()?.updatedByUid === auth.currentUser?.uid) {
      await deleteDoc(docRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, pathForDelete);
  }
}

export async function getCurrentUserIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

async function computeSubscriptionDocId(uid: string, endpoint: string): Promise<string> {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(endpoint);
    const digest = await crypto.subtle.digest('SHA-256', data);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 24);
    return `${safeUid}_${hex}`;
  }
  // Fallback deterministic hash if SubtleCrypto is unavailable
  let hash = 2166136261;
  for (let i = 0; i < endpoint.length; i++) {
    hash ^= endpoint.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${safeUid}_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * Save or update the current device's Web Push subscription in Firestore.
 */
export async function savePushSubscriptionToFirestore(
  uid: string,
  testerId: TesterId,
  sub: PushSubscriptionPayload
): Promise<string> {
  if (!isValidTesterId(testerId)) {
    throw new Error(`Invalid tester ID: ${testerId}`);
  }
  const safeEndpoint = sub.endpoint.trim();
  const safeP256dh = sub.p256dh.trim();
  const safeAuth = sub.auth.trim();
  if (!safeEndpoint.startsWith('https://') || safeEndpoint.length > 2048) {
    throw new Error('Invalid push subscription endpoint');
  }
  if (safeP256dh.length < 10 || safeP256dh.length > 256 || safeAuth.length < 10 || safeAuth.length > 256) {
    throw new Error('Invalid push subscription keys');
  }

  const docId = await computeSubscriptionDocId(uid, safeEndpoint);
  const docRef = doc(db, 'pushSubscriptions', docId);
  const pathForWrite = `pushSubscriptions/${docId}`;
  const safeUserAgent = (typeof navigator !== 'undefined' ? navigator.userAgent : '').slice(0, 250);

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        testerId,
        endpoint: safeEndpoint,
        p256dh: safeP256dh,
        auth: safeAuth,
        userAgent: safeUserAgent,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        calendarId: CALENDAR_ID,
        uid,
        testerId,
        endpoint: safeEndpoint,
        p256dh: safeP256dh,
        auth: safeAuth,
        userAgent: safeUserAgent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pathForWrite);
  }
}

/**
 * Remove the current device's Web Push subscription from Firestore.
 */
export async function deletePushSubscriptionFromFirestore(
  uid: string,
  endpoint: string
): Promise<void> {
  const safeEndpoint = endpoint.trim();
  if (!safeEndpoint) return;

  const docId = await computeSubscriptionDocId(uid, safeEndpoint);
  const docRef = doc(db, 'pushSubscriptions', docId);
  const pathForDelete = `pushSubscriptions/${docId}`;

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      return;
    }
    if (existingSnap.data()?.uid === uid) {
      await deleteDoc(docRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, pathForDelete);
  }
}

/**
 * Delete a single tester's rating for a given day from Firestore.
 */
export async function deleteRatingFromFirestore(
  day: number,
  testerId: TesterId
): Promise<void> {
  const safeDay = Math.min(24, Math.max(1, Math.round(day)));
  if (!isValidTesterId(testerId)) {
    throw new Error(`Invalid tester ID: ${testerId}`);
  }

  const docId = `day_${safeDay}_${testerId}`;
  const docRef = doc(db, 'ratings', docId);
  const pathForDelete = `ratings/${docId}`;

  try {
    await deleteDoc(docRef);
    await deleteRatingImageFromFirestore(safeDay, testerId).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, pathForDelete);
  }
}

export async function loadUserProfilePreference(uid: string): Promise<TesterId | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const selected = snap.data().selectedTesterId;
      if (typeof selected === 'string' && isValidTesterId(selected)) {
        return selected;
      }
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProfilePreference(
  uid: string,
  selectedTesterId: TesterId
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), {
      selectedTesterId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
