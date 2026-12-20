import React, { useState, useEffect, useRef } from 'react';
import { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { CalendarRatings, CalendarReplies, TesterId, UserRating } from './types.ts';
import { INITIAL_BEERS } from './data/initialBeers.ts';
import { Header } from './components/Header.tsx';
import { CalendarOverview } from './components/CalendarOverview.tsx';
import { DayView } from './components/DayView.tsx';
import { LeaderboardView } from './components/LeaderboardView.tsx';
import { TasteProfileView } from './components/TasteProfileView.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { SnowfallOverlay } from './components/SnowfallOverlay.tsx';
import {
  addRatingReplyToFirestore,
  deleteRatingFromFirestore,
  deleteRatingImageFromFirestore,
  deleteRatingReplyFromFirestore,
  getCurrentUserIdToken,
  inferTesterIdFromEmail,
  isValidTesterId,
  loadUserProfilePreference,
  saveRatingImageToFirestore,
  saveRatingToFirestore,
  saveUserProfilePreference,
  signInWithUsernameAndPassword,
  signOutUser,
  subscribeToAuth,
  subscribeToRatingReplies,
  subscribeToRatings,
} from './firebase.ts';
import firebaseConfig from '../firebase-applet-config.json';

const LEGACY_RATINGS_STORAGE_KEY = 'julol_calendar_ratings_2026';
const ACTIVE_TESTER_STORAGE_KEY = 'julol_active_tester_2026';

type AppView = 'day' | 'calendar' | 'leaderboard' | 'profile';

const VIEW_ORDER: Record<AppView, number> = {
  day: 0,
  calendar: 1,
  leaderboard: 2,
  profile: 3,
};

const pageTransitionVariants = {
  enter: (direction: number) => ({
    opacity: 0,
    x: direction * 28,
    scale: 0.985,
    filter: 'blur(4px)',
  }),
  center: {
    opacity: 1,
    x: 0,
    scale: 1,
    filter: 'blur(0px)',
    transition: {
      duration: 0.26,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction * -24,
    scale: 0.99,
    filter: 'blur(3px)',
    transition: {
      duration: 0.16,
      ease: [0.4, 0, 1, 1] as const,
    },
  }),
};

function formatDatabaseError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("Quota exceeded for quota metric 'Free daily read units per project (free tier database)'")) {
    return `Firestore-kvoten är tillfälligt full för idag och återställs imorgon. Se databasen i Firebase Console: https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
  }
  if (raw.includes('Quota exceeded')) {
    return 'Firestore-kvoten för den fria nivån är tillfälligt full och återställs imorgon.';
  }
  return 'Kunde inte synka med databasen. Kontrollera din anslutning eller logga in igen.';
}

function getTodayHatchDay(): number {
  const today = new Date();
  if (today.getMonth() === 11) {
    return Math.min(24, Math.max(1, today.getDate()));
  }
  return 1;
}

function getDayFromUrl(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('day');
  if (!raw) return null;
  const parsed = Number(raw);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 24) {
    return parsed;
  }
  return null;
}

async function triggerFirstRatingNotification(day: number): Promise<void> {
  try {
    const idToken = await getCurrentUserIdToken();
    if (!idToken) return;
    await fetch('/api/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ mode: 'rating', day }),
    });
  } catch {
    // Non-blocking: push failures must never disrupt rating persistence
  }
}

export default function App() {
  const [selectedDay, setSelectedDay] = useState<number>(
    () => getDayFromUrl() ?? getTodayHatchDay()
  );
  const [currentView, setCurrentView] = useState<AppView>('day');
  const [navDirection, setNavDirection] = useState<number>(1);
  const [snowActiveUntil, setSnowActiveUntil] = useState<number | null>(null);

  // Firebase Auth & Shared Database state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [savingState, setSavingState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [dbError, setDbError] = useState<string | null>(null);

  // Active tester (locked to the signed-in account)
  const [activeTesterId, setActiveTesterId] = useState<TesterId>(() => {
    const saved = localStorage.getItem(ACTIVE_TESTER_STORAGE_KEY);
    if (saved && isValidTesterId(saved)) {
      return saved;
    }
    return 'isak';
  });

  // Static beer catalog
  const beers = INITIAL_BEERS;

  // Ratings & threaded replies maps (Firestore is the sole source of truth)
  const [ratings, setRatings] = useState<CalendarRatings>({});
  const [replies, setReplies] = useState<CalendarReplies>({});
  const remoteRatingsRef = useRef<CalendarRatings>({});

  // Debounce timers and pending optimistic payloads for smooth slider writes
  const pendingTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pendingPayloadsRef = useRef<
    Record<string, { day: number; testerId: TesterId; userRating: UserRating }>
  >({});
  const activeWritesCountRef = useRef<number>(0);
  const savedResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Remove any legacy locally cached ratings and clean deep-link ?day= query param
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_RATINGS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }

    if (typeof window !== 'undefined' && getDayFromUrl() !== null) {
      const url = new URL(window.location.href);
      url.searchParams.delete('day');
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  // Handle Service Worker notification click deep-links when app is already open
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; day?: unknown } | null;
      if (data?.type === 'OPEN_DAY') {
        const dayNum = Number(data.day);
        if (Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 24) {
          setSelectedDay(dayNum);
          setCurrentView('day');
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', handleMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleMessage);
    };
  }, []);

  // Subscribe to Firebase Auth and lock activeTesterId to the signed-in user
  useEffect(() => {
    const unsubscribe = subscribeToAuth((user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (user) {
        const inferred = inferTesterIdFromEmail(user.email);
        if (inferred) {
          setActiveTesterId(inferred);
          localStorage.setItem(ACTIVE_TESTER_STORAGE_KEY, inferred);
        }
      } else {
        setSavingState('idle');
        remoteRatingsRef.current = {};
        setRatings({});
        setReplies({});
      }
    });
    return () => unsubscribe();
  }, []);

  // Cleanup debounce timers on unmount
  useEffect(() => {
    return () => {
      Object.values(pendingTimersRef.current).forEach((timer) => clearTimeout(timer));
      if (savedResetTimerRef.current) {
        clearTimeout(savedResetTimerRef.current);
      }
    };
  }, []);

  // Subscribe to Firestore ratings & sync profile preference only when authenticated
  useEffect(() => {
    if (!authReady || !authUser) {
      return;
    }

    let isCancelled = false;

    const inferred = inferTesterIdFromEmail(authUser.email);
    if (!inferred) {
      loadUserProfilePreference(authUser.uid)
        .then((preferredTester) => {
          if (!isCancelled && preferredTester) {
            setActiveTesterId(preferredTester);
            localStorage.setItem(ACTIVE_TESTER_STORAGE_KEY, preferredTester);
          }
        })
        .catch((err) => {
          console.warn('Could not load profile preference:', err);
        });
    }

    const unsubscribeRatings = subscribeToRatings(
      (remoteRatings) => {
        if (isCancelled) return;
        remoteRatingsRef.current = remoteRatings;
        const merged: CalendarRatings = { ...remoteRatings };
        // Preserve in-flight slider edits currently awaiting debounced Firestore write
        for (const pending of Object.values(pendingPayloadsRef.current)) {
          merged[pending.day] = {
            ...(merged[pending.day] || {}),
            [pending.testerId]: pending.userRating,
          };
        }
        setRatings(merged);
        setDbError(null);
      },
      (err) => {
        if (isCancelled) return;
        setDbError(formatDatabaseError(err));
      }
    );

    const unsubscribeReplies = subscribeToRatingReplies(
      (remoteReplies) => {
        if (isCancelled) return;
        setReplies(remoteReplies);
      },
      (err) => {
        if (isCancelled) return;
        setDbError(formatDatabaseError(err));
      }
    );

    return () => {
      isCancelled = true;
      unsubscribeRatings();
      unsubscribeReplies();
    };
  }, [authReady, authUser]);

  // Handle Username/Email + Password Sign-In
  const handleLoginSubmit = async (usernameOrEmail: string, password: string) => {
    setIsSigningIn(true);
    setLoginError(null);
    setDbError(null);
    try {
      const user = await signInWithUsernameAndPassword(usernameOrEmail, password);
      const inferredTester = inferTesterIdFromEmail(user.email);
      if (inferredTester) {
        setActiveTesterId(inferredTester);
        localStorage.setItem(ACTIVE_TESTER_STORAGE_KEY, inferredTester);
        try {
          await saveUserProfilePreference(user.uid, inferredTester);
        } catch (prefErr) {
          console.warn('Could not sync inferred profile preference:', prefErr);
        }
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found' ||
        code === 'auth/invalid-email'
      ) {
        setLoginError('Fel användarnamn eller lösenord.');
      } else if (code === 'auth/operation-not-allowed') {
        setLoginError(
          'E-post/lösenord är inte aktiverat i Firebase Console ännu (Authentication → Sign-in method → Email/Password).'
        );
      } else if (code === 'auth/too-many-requests') {
        setLoginError('För många inloggningsförsök. Vänta en stund och försök igen.');
      } else if (code === 'auth/user-disabled') {
        setLoginError('Detta konto har inaktiverats.');
      } else {
        setLoginError('Inloggningen misslyckades. Försök igen.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  // Handle Sign-Out (returns user to mandatory LoginScreen so another profile can log in)
  const handleSignOut = async () => {
    setDbError(null);
    setLoginError(null);
    Object.values(pendingTimersRef.current).forEach((timer) => clearTimeout(timer));
    pendingTimersRef.current = {};
    pendingPayloadsRef.current = {};
    try {
      await signOutUser();
    } catch {
      setDbError('Kunde inte logga ut just nu.');
    }
  };

  // Update rating optimistically for the locked active tester and persist debounced to Firestore
  const handleUpdateRating = (day: number, testerId: TesterId, userRating: UserRating) => {
    if (!authUser || testerId !== activeTesterId) return;

    const writeKey = `${day}_${testerId}`;
    pendingPayloadsRef.current[writeKey] = { day, testerId, userRating };

    // Immediate in-memory optimistic state update for responsive slider dragging
    setRatings((prev) => ({
      ...prev,
      [day]: {
        ...(prev[day] || {}),
        [testerId]: userRating,
      },
    }));

    setSavingState('saving');
    if (savedResetTimerRef.current) {
      clearTimeout(savedResetTimerRef.current);
      savedResetTimerRef.current = null;
    }

    if (pendingTimersRef.current[writeKey]) {
      clearTimeout(pendingTimersRef.current[writeKey]);
    }

    const uid = authUser.uid;
    pendingTimersRef.current[writeKey] = setTimeout(async () => {
      delete pendingTimersRef.current[writeKey];
      const latestPayload = pendingPayloadsRef.current[writeKey];
      if (!latestPayload) return;

      activeWritesCountRef.current += 1;
      try {
        const { created } = await saveRatingToFirestore(
          latestPayload.day,
          latestPayload.testerId,
          latestPayload.userRating,
          uid
        );
        if (created) {
          void triggerFirstRatingNotification(latestPayload.day);
        }
        if (pendingPayloadsRef.current[writeKey] === latestPayload) {
          delete pendingPayloadsRef.current[writeKey];
        }
        setDbError(null);
        activeWritesCountRef.current = Math.max(0, activeWritesCountRef.current - 1);
        if (activeWritesCountRef.current === 0 && Object.keys(pendingTimersRef.current).length === 0) {
          setSavingState('saved');
          savedResetTimerRef.current = setTimeout(() => {
            setSavingState('idle');
          }, 2000);
        }
      } catch (err) {
        activeWritesCountRef.current = Math.max(0, activeWritesCountRef.current - 1);
        delete pendingPayloadsRef.current[writeKey];
        // Revert UI back to confirmed database state on write failure
        const reverted: CalendarRatings = { ...remoteRatingsRef.current };
        for (const pending of Object.values(pendingPayloadsRef.current)) {
          reverted[pending.day] = {
            ...(reverted[pending.day] || {}),
            [pending.testerId]: pending.userRating,
          };
        }
        setRatings(reverted);
        setSavingState('error');
        setDbError(formatDatabaseError(err));
      }
    }, 300);
  };

  // Actively save tasting notes and optional attached photo together (uploads photo before flipping hasImage)
  const handleSaveNotesAndImage = async (
    day: number,
    testerId: TesterId,
    userRating: UserRating,
    imageAction: { type: 'none' } | { type: 'set'; dataUrl: string } | { type: 'remove' }
  ): Promise<boolean> => {
    if (!authUser || testerId !== activeTesterId) return false;

    const writeKey = `${day}_${testerId}`;
    if (pendingTimersRef.current[writeKey]) {
      clearTimeout(pendingTimersRef.current[writeKey]);
      delete pendingTimersRef.current[writeKey];
    }
    delete pendingPayloadsRef.current[writeKey];

    setSavingState('saving');
    if (savedResetTimerRef.current) {
      clearTimeout(savedResetTimerRef.current);
      savedResetTimerRef.current = null;
    }

    const uid = authUser.uid;
    const nextHasImage =
      imageAction.type === 'set'
        ? true
        : imageAction.type === 'remove'
        ? false
        : Boolean(userRating.hasImage);
    const nextRating: UserRating = {
      ...userRating,
      hasImage: nextHasImage,
    };

    activeWritesCountRef.current += 1;
    try {
      if (imageAction.type === 'set') {
        await saveRatingImageToFirestore(day, testerId, imageAction.dataUrl, uid);
      }

      await saveRatingToFirestore(day, testerId, nextRating, uid);

      if (imageAction.type === 'remove') {
        await deleteRatingImageFromFirestore(day, testerId).catch(() => {});
      }

      setRatings((prev) => ({
        ...prev,
        [day]: {
          ...(prev[day] || {}),
          [testerId]: nextRating,
        },
      }));
      setDbError(null);
      activeWritesCountRef.current = Math.max(0, activeWritesCountRef.current - 1);
      if (activeWritesCountRef.current === 0 && Object.keys(pendingTimersRef.current).length === 0) {
        setSavingState('saved');
        savedResetTimerRef.current = setTimeout(() => {
          setSavingState('idle');
        }, 2000);
      }
      return true;
    } catch (err) {
      activeWritesCountRef.current = Math.max(0, activeWritesCountRef.current - 1);
      setSavingState('error');
      setDbError(formatDatabaseError(err));
      return false;
    }
  };

  // Clear the active tester's rating for a specific day in Firestore
  const handleClearRating = async (day: number, testerId: TesterId) => {
    if (!authUser || testerId !== activeTesterId) return;

    const writeKey = `${day}_${testerId}`;
    if (pendingTimersRef.current[writeKey]) {
      clearTimeout(pendingTimersRef.current[writeKey]);
      delete pendingTimersRef.current[writeKey];
    }
    delete pendingPayloadsRef.current[writeKey];

    // Optimistic removal in memory
    setRatings((prev) => {
      const existingDay = prev[day];
      if (!existingDay || existingDay[testerId] === undefined) return prev;
      const nextDay = { ...existingDay };
      delete nextDay[testerId];
      return {
        ...prev,
        [day]: nextDay,
      };
    });

    setSavingState('saving');
    if (savedResetTimerRef.current) {
      clearTimeout(savedResetTimerRef.current);
      savedResetTimerRef.current = null;
    }

    activeWritesCountRef.current += 1;
    try {
      await deleteRatingFromFirestore(day, testerId);
      setDbError(null);
      activeWritesCountRef.current = Math.max(0, activeWritesCountRef.current - 1);
      if (activeWritesCountRef.current === 0 && Object.keys(pendingTimersRef.current).length === 0) {
        setSavingState('saved');
        savedResetTimerRef.current = setTimeout(() => {
          setSavingState('idle');
        }, 2000);
      }
    } catch (err) {
      activeWritesCountRef.current = Math.max(0, activeWritesCountRef.current - 1);
      const reverted: CalendarRatings = { ...remoteRatingsRef.current };
      for (const pending of Object.values(pendingPayloadsRef.current)) {
        reverted[pending.day] = {
          ...(reverted[pending.day] || {}),
          [pending.testerId]: pending.userRating,
        };
      }
      setRatings(reverted);
      setSavingState('error');
      setDbError(formatDatabaseError(err));
    }
  };

  // Post a threaded reply on a tester's rating/comment
  const handleAddReply = async (
    day: number,
    targetTesterId: TesterId,
    text: string
  ): Promise<boolean> => {
    if (!authUser) return false;
    const trimmed = text.trim();
    if (!trimmed) return false;
    try {
      await addRatingReplyToFirestore(day, targetTesterId, activeTesterId, authUser.uid, trimmed);
      setDbError(null);
      return true;
    } catch (err) {
      setDbError(formatDatabaseError(err));
      return false;
    }
  };

  // Delete a threaded reply authored by the signed-in user
  const handleDeleteReply = async (replyId: string): Promise<void> => {
    if (!authUser) return;
    try {
      await deleteRatingReplyFromFirestore(replyId);
      setDbError(null);
    } catch (err) {
      setDbError(formatDatabaseError(err));
    }
  };

  // Initial auth loading screen
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0c1412] text-slate-100 flex flex-col items-center justify-center gap-3 font-sans">
        <span className="text-3xl">🎄</span>
        <div className="flex items-center gap-2 text-sm text-amber-200">
          <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
          <span>Laddar Julölskalendern...</span>
        </div>
      </div>
    );
  }

  // Mandatory Login Gate before accessing the app
  if (!authUser) {
    return (
      <>
        <LoginScreen
          onSubmit={handleLoginSubmit}
          isSigningIn={isSigningIn}
          error={loginError}
        />
        <OfflineIndicator />
      </>
    );
  }

  const switchView = (nextView: AppView) => {
    if (nextView !== currentView) {
      setNavDirection(VIEW_ORDER[nextView] >= VIEW_ORDER[currentView] ? 1 : -1);
      setCurrentView(nextView);
      if (typeof window !== 'undefined' && window.scrollY > 120) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const handleNavigate = (view: AppView) => {
    if (view === 'day') {
      setSelectedDay(getTodayHatchDay());
    }
    switchView(view);
  };

  const handleOpenDay = (day: number) => {
    setSelectedDay(day);
    switchView('day');
  };

  const handleTriggerSnow = () => {
    setSnowActiveUntil(Date.now() + 10_000);
  };

  const currentBeer = beers.find((b) => b.day === selectedDay) || beers[0];
  const currentDayRatings = ratings[selectedDay] || {};
  const currentDayReplies = replies[selectedDay] || {};

  return (
    <div className="min-h-screen bg-[#0c1412] text-slate-100 selection:bg-amber-500 selection:text-slate-950 flex flex-col font-sans">
      {/* Universal Top Navigation Header */}
      <Header
        currentView={currentView}
        onNavigate={handleNavigate}
        onTriggerSnow={handleTriggerSnow}
        isSnowing={snowActiveUntil !== null}
        activeTesterId={activeTesterId}
        activeUserUid={authUser.uid}
        selectedDay={selectedDay}
        onSignOut={handleSignOut}
      />

      {/* Shared Database Error Notice */}
      {dbError && (
        <div className="border-b border-red-500/30 bg-red-950/50 px-4 py-2.5">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 text-xs text-red-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{dbError}</span>
            </div>
            <button
              type="button"
              onClick={() => setDbError(null)}
              className="text-red-300 hover:text-white underline shrink-0"
            >
              Stäng
            </button>
          </div>
        </div>
      )}

      {/* Main App Content Viewport with directional view transitions */}
      <main className="flex-1 pb-16 overflow-x-clip">
        <AnimatePresence mode="wait" custom={navDirection} initial={false}>
          <motion.div
            key={currentView}
            custom={navDirection}
            variants={pageTransitionVariants}
            initial="enter"
            animate="center"
            exit="exit"
          >
            {currentView === 'calendar' && (
              <CalendarOverview
                beers={beers}
                ratings={ratings}
                activeTesterId={activeTesterId}
                onSelectDay={handleOpenDay}
              />
            )}

            {currentView === 'day' && (
              <DayView
                day={selectedDay}
                beer={currentBeer}
                totalDays={beers.length}
                ratings={currentDayRatings}
                replies={currentDayReplies}
                activeTesterId={activeTesterId}
                activeUserUid={authUser.uid}
                onUpdateRating={handleUpdateRating}
                onSaveNotesAndImage={handleSaveNotesAndImage}
                onClearRating={handleClearRating}
                onAddReply={handleAddReply}
                onDeleteReply={handleDeleteReply}
                onNavigateDay={(day) => setSelectedDay(day)}
                isAuthenticated={Boolean(authUser)}
                onSignIn={() => {}}
                isSigningIn={isSigningIn}
                savingState={savingState}
              />
            )}

            {currentView === 'leaderboard' && (
              <LeaderboardView
                beers={beers}
                ratings={ratings}
                activeTesterId={activeTesterId}
                onSelectDay={handleOpenDay}
              />
            )}

            {currentView === 'profile' && (
              <TasteProfileView
                beers={beers}
                ratings={ratings}
                activeTesterId={activeTesterId}
                onSelectDay={handleOpenDay}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>
      <OfflineIndicator />
      <SnowfallOverlay
        activeUntil={snowActiveUntil}
        onComplete={() => setSnowActiveUntil(null)}
      />
    </div>
  );
}
