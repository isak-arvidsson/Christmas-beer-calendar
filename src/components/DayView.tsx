import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Thermometer,
  MapPin,
  Trash2,
  X,
  Check,
  RotateCcw,
  ImagePlus,
  Image as ImageIcon,
  Loader2,
  AlertCircle,
  MessageSquare,
  Send,
} from 'lucide-react';
import { BeerDay, DayRatings, DayReplies, TesterId, UserRating } from '../types.ts';
import { TESTERS } from '../data/initialBeers.ts';
import { BeerBottleIllustration } from './BeerBottleIllustration.tsx';
import { RatingSlider } from './RatingSlider.tsx';
import { computeDayRatingStats, getScoreStyle } from '../utils/colors.ts';
import { compressImageFileToDataUrl } from '../utils/imageCompression.ts';
import { loadRatingImageFromFirestore } from '../firebase.ts';

function formatReplyTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const timeStr = date.toLocaleTimeString('sv-SE', {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (isToday) {
    return `Idag ${timeStr}`;
  }
  const dayMonth = date.toLocaleDateString('sv-SE', {
    day: 'numeric',
    month: 'short',
  });
  return `${dayMonth} ${timeStr}`;
}

type PendingImageAction =
  | { type: 'none' }
  | { type: 'set'; dataUrl: string }
  | { type: 'remove' };

interface ImageViewerState {
  testerName: string;
  avatarColor: string;
  shortName: string;
  notes?: string;
  src: string | null;
  isLoading: boolean;
  error: string | null;
}

const dayContentVariants = {
  enter: (direction: number) => ({
    opacity: 0,
    x: direction * 44,
    rotateY: direction * 6,
    scale: 0.975,
    filter: 'blur(4px)',
  }),
  center: {
    opacity: 1,
    x: 0,
    rotateY: 0,
    scale: 1,
    filter: 'blur(0px)',
    transition: {
      duration: 0.28,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction * -38,
    rotateY: direction * -5,
    scale: 0.98,
    filter: 'blur(3px)',
    transition: {
      duration: 0.16,
      ease: [0.4, 0, 1, 1] as const,
    },
  }),
};

const dayNumberVariants = {
  enter: (direction: number) => ({
    y: direction * 20,
    opacity: 0,
    scale: 0.8,
  }),
  center: {
    y: 0,
    opacity: 1,
    scale: 1,
    transition: {
      type: 'spring' as const,
      stiffness: 460,
      damping: 28,
    },
  },
  exit: (direction: number) => ({
    y: direction * -20,
    opacity: 0,
    scale: 0.8,
    transition: {
      duration: 0.14,
      ease: 'easeIn' as const,
    },
  }),
};

interface DayViewProps {
  day: number;
  beer: BeerDay;
  totalDays: number;
  ratings: DayRatings;
  replies: DayReplies;
  activeTesterId: TesterId;
  activeUserUid: string;
  onUpdateRating: (day: number, testerId: TesterId, rating: UserRating) => void;
  onSaveNotesAndImage: (
    day: number,
    testerId: TesterId,
    rating: UserRating,
    imageAction: PendingImageAction
  ) => Promise<boolean>;
  onClearRating: (day: number, testerId: TesterId) => Promise<void> | void;
  onAddReply: (day: number, targetTesterId: TesterId, text: string) => Promise<boolean>;
  onDeleteReply: (replyId: string) => Promise<void>;
  onNavigateDay: (day: number) => void;
  isAuthenticated: boolean;
  onSignIn: () => void;
  isSigningIn: boolean;
  savingState: 'idle' | 'saving' | 'saved' | 'error';
}

export const DayView: React.FC<DayViewProps> = ({
  day,
  beer,
  totalDays,
  ratings,
  replies,
  activeTesterId,
  activeUserUid,
  onUpdateRating,
  onSaveNotesAndImage,
  onClearRating,
  onAddReply,
  onDeleteReply,
  onNavigateDay,
  isAuthenticated,
  onSignIn,
  isSigningIn,
  savingState,
}) => {
  const activeTester = TESTERS.find((t) => t.id === activeTesterId) || TESTERS[0];
  const userCurrentRating = ratings[activeTesterId];
  const userHasRated = userCurrentRating !== undefined && typeof userCurrentRating.score === 'number';

  // Track direction of day stepping (+1 forward, -1 backward) synchronously for instant directional animation
  const [[trackedDay, dayDirection], setDayTrack] = useState<[number, number]>([day, 1]);
  let effectiveDirection = dayDirection;
  if (day !== trackedDay) {
    effectiveDirection = day > trackedDay ? 1 : -1;
    setDayTrack([day, effectiveDirection]);
  }

  // Local state for immediate slider & notes responsiveness
  const [sliderScore, setSliderScore] = useState<number>(userCurrentRating?.score ?? 7.0);
  const [tastingNotes, setTastingNotes] = useState<string>(userCurrentRating?.notes ?? '');
  const [pendingImageAction, setPendingImageAction] = useState<PendingImageAction>({ type: 'none' });
  const [isCompressingImage, setIsCompressingImage] = useState<boolean>(false);
  const [isSavingNotes, setIsSavingNotes] = useState<boolean>(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [hasSavedFeedback, setHasSavedFeedback] = useState<boolean>(false);
  const [hasSavedNotesFeedback, setHasSavedNotesFeedback] = useState<boolean>(false);
  const [isClearDialogOpen, setIsClearDialogOpen] = useState<boolean>(false);
  const [isClearing, setIsClearing] = useState<boolean>(false);
  const [viewerState, setViewerState] = useState<ImageViewerState | null>(null);
  const [openReplyBoxFor, setOpenReplyBoxFor] = useState<TesterId | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Partial<Record<TesterId, string>>>({});
  const [submittingReplyFor, setSubmittingReplyFor] = useState<TesterId | null>(null);
  const [deletingReplyId, setDeletingReplyId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageCacheRef = useRef<Record<string, string>>({});

  const savedScore = userHasRated ? userCurrentRating.score : undefined;
  const savedNotes = (userCurrentRating?.notes ?? '').trim();
  const savedHasImage = userCurrentRating?.hasImage === true;

  const hasPendingScoreChange =
    savedScore !== undefined && Math.abs(sliderScore - savedScore) > 0.001;
  const hasPendingNotesOrImageChange =
    tastingNotes.trim() !== savedNotes || pendingImageAction.type !== 'none';

  // Sync slider score when day, active tester, or saved score changes
  useEffect(() => {
    setSliderScore(savedScore ?? 7.0);
  }, [day, activeTesterId, savedScore]);

  // Sync tasting notes when switching day/tester or when the saved note changes in Firestore
  useEffect(() => {
    setTastingNotes(savedNotes);
  }, [day, activeTesterId, savedNotes]);

  // Reset staged image, errors, dialogs, reply drafts, and viewer when changing day or tester
  useEffect(() => {
    setPendingImageAction({ type: 'none' });
    setImageError(null);
    setHasSavedNotesFeedback(false);
    setIsClearDialogOpen(false);
    setViewerState(null);
    setOpenReplyBoxFor(null);
    setReplyDrafts({});
  }, [day, activeTesterId]);

  useEffect(() => {
    if (!isClearDialogOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isClearing) {
        setIsClearDialogOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isClearDialogOpen, isClearing]);

  useEffect(() => {
    if (!viewerState) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewerState(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewerState]);

  const handleConfirmClear = async () => {
    if (!isAuthenticated || isClearing) return;
    setIsClearing(true);
    try {
      await onClearRating(day, activeTesterId);
      delete imageCacheRef.current[`${day}_${activeTesterId}`];
      setSliderScore(7.0);
      setTastingNotes('');
      setPendingImageAction({ type: 'none' });
      setImageError(null);
      setIsClearDialogOpen(false);
    } finally {
      setIsClearing(false);
    }
  };

  const stats = computeDayRatingStats(ratings);
  const averageStyle = stats.average !== null ? getScoreStyle(stats.average) : null;

  // Stage slider value locally without saving until the user explicitly confirms
  const handleScoreChange = (newScore: number) => {
    if (!isAuthenticated) return;
    setSliderScore(newScore);
  };

  // Persist the staged score when explicitly confirmed (keeps existing saved comment & image flag intact)
  const handleConfirmScore = () => {
    if (!isAuthenticated) return;
    onUpdateRating(day, activeTesterId, {
      score: sliderScore,
      notes: savedNotes,
      flavorTags: [],
      hasImage: savedHasImage,
      ratedAt: new Date().toISOString(),
    });
    setHasSavedFeedback(true);
    setTimeout(() => setHasSavedFeedback(false), 1500);
  };

  // Revert an unconfirmed slider adjustment back to the saved score
  const handleCancelScore = () => {
    if (savedScore !== undefined) {
      setSliderScore(savedScore);
    }
  };

  // Handle user picking an image file from device/camera
  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input so choosing the same file again triggers onChange
    e.target.value = '';
    if (!file || !isAuthenticated || !userHasRated) return;

    setImageError(null);
    setIsCompressingImage(true);
    try {
      const compressedDataUrl = await compressImageFileToDataUrl(file);
      setPendingImageAction({ type: 'set', dataUrl: compressedDataUrl });
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : 'Kunde inte bifoga bilden. Försök med en annan bild.'
      );
    } finally {
      setIsCompressingImage(false);
    }
  };

  // Actively save trimmed comment + staged image change when clicking Save
  const handleSaveNotes = async () => {
    if (!isAuthenticated || !userHasRated || savedScore === undefined || isSavingNotes) return;
    const trimmedNotes = tastingNotes.trim();
    setTastingNotes(trimmedNotes);
    setImageError(null);
    setIsSavingNotes(true);

    const actionToCommit = pendingImageAction;
    try {
      const ok = await onSaveNotesAndImage(
        day,
        activeTesterId,
        {
          score: savedScore,
          notes: trimmedNotes,
          flavorTags: [],
          hasImage: savedHasImage,
          ratedAt: new Date().toISOString(),
        },
        actionToCommit
      );
      if (ok) {
        const cacheKey = `${day}_${activeTesterId}`;
        if (actionToCommit.type === 'set') {
          imageCacheRef.current[cacheKey] = actionToCommit.dataUrl;
        } else if (actionToCommit.type === 'remove') {
          delete imageCacheRef.current[cacheKey];
        }
        setPendingImageAction({ type: 'none' });
        setHasSavedNotesFeedback(true);
        setTimeout(() => setHasSavedNotesFeedback(false), 1800);
      }
    } finally {
      setIsSavingNotes(false);
    }
  };

  const handleCancelNotes = () => {
    setTastingNotes(savedNotes);
    setPendingImageAction({ type: 'none' });
    setImageError(null);
  };

  const handleSubmitReply = async (targetTesterId: TesterId) => {
    if (!isAuthenticated || !userHasRated || submittingReplyFor) return;
    const text = (replyDrafts[targetTesterId] || '').trim();
    if (!text) return;

    setSubmittingReplyFor(targetTesterId);
    try {
      const ok = await onAddReply(day, targetTesterId, text);
      if (ok) {
        setReplyDrafts((prev) => ({ ...prev, [targetTesterId]: '' }));
        setOpenReplyBoxFor(null);
      }
    } finally {
      setSubmittingReplyFor(null);
    }
  };

  const handleRemoveReply = async (replyId: string) => {
    if (!isAuthenticated || deletingReplyId) return;
    setDeletingReplyId(replyId);
    try {
      await onDeleteReply(replyId);
    } finally {
      setDeletingReplyId(null);
    }
  };

  // Open lightbox viewer and load image on demand (or show staged preview immediately)
  const handleOpenImageViewer = async (
    testerId: TesterId,
    testerName: string,
    avatarColor: string,
    shortName: string,
    notes?: string,
    overrideDataUrl?: string
  ) => {
    if (overrideDataUrl) {
      setViewerState({
        testerName,
        avatarColor,
        shortName,
        notes,
        src: overrideDataUrl,
        isLoading: false,
        error: null,
      });
      return;
    }

    const cacheKey = `${day}_${testerId}`;
    const cached = imageCacheRef.current[cacheKey];
    if (cached) {
      setViewerState({
        testerName,
        avatarColor,
        shortName,
        notes,
        src: cached,
        isLoading: false,
        error: null,
      });
      return;
    }

    setViewerState({
      testerName,
      avatarColor,
      shortName,
      notes,
      src: null,
      isLoading: true,
      error: null,
    });

    try {
      const loaded = await loadRatingImageFromFirestore(day, testerId);
      if (loaded) {
        imageCacheRef.current[cacheKey] = loaded;
        setViewerState((prev) =>
          prev ? { ...prev, src: loaded, isLoading: false, error: null } : null
        );
      } else {
        setViewerState((prev) =>
          prev
            ? { ...prev, src: null, isLoading: false, error: 'Bilden kunde inte hittas.' }
            : null
        );
      }
    } catch {
      setViewerState((prev) =>
        prev
          ? {
              ...prev,
              src: null,
              isLoading: false,
              error: 'Kunde inte ladda bilden just nu. Kontrollera din anslutning.',
            }
          : null
      );
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {/* Top Breadcrumb & Day Stepper Bar */}
      <div className="flex items-center justify-between gap-4 mb-6">
        <motion.button
          type="button"
          whileTap={day > 1 ? { scale: 0.94, x: -2 } : undefined}
          onClick={() => day > 1 && onNavigateDay(day - 1)}
          disabled={day <= 1}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#14201c] text-slate-300 hover:text-white hover:bg-slate-800 hover:border-amber-500/45 transition-colors border border-amber-950/40 disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Föregående dag</span>
          <span className="sm:hidden">Dag {Math.max(1, day - 1)}</span>
        </motion.button>

        {/* Animated Rolling Day Indicator */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-center">
            <span className="text-xs uppercase tracking-wider text-amber-400 font-semibold">
              December
            </span>
            <span className="relative inline-flex h-8 min-w-[2.1ch] items-center justify-center overflow-hidden">
              <AnimatePresence mode="popLayout" custom={effectiveDirection} initial={false}>
                <motion.span
                  key={day}
                  custom={effectiveDirection}
                  variants={dayNumberVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  className="inline-block text-xl sm:text-2xl font-extrabold text-white font-cinzel tabular-nums"
                >
                  {day}
                </motion.span>
              </AnimatePresence>
            </span>
            <span className="text-xs text-slate-500 font-mono">/ {totalDays}</span>
          </div>
        </div>

        <motion.button
          type="button"
          whileTap={day < totalDays ? { scale: 0.94, x: 2 } : undefined}
          onClick={() => day < totalDays && onNavigateDay(day + 1)}
          disabled={day >= totalDays}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#14201c] text-slate-300 hover:text-white hover:bg-slate-800 hover:border-amber-500/45 transition-colors border border-amber-950/40 disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <span className="hidden sm:inline">Nästa dag</span>
          <span className="sm:hidden">Dag {Math.min(totalDays, day + 1)}</span>
          <ChevronRight className="w-4 h-4" />
        </motion.button>
      </div>

      {/* Main 2-Column Split Layout with directional hatch-flip transition */}
      <div className="[perspective:1200px]">
        <AnimatePresence mode="wait" custom={effectiveDirection} initial={false}>
          <motion.div
            key={day}
            custom={effectiveDirection}
            variants={dayContentVariants}
            initial="enter"
            animate="center"
            exit="exit"
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start"
          >
            {/* Left Column: Beer Showcase Card with Circular Progress (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
          <div className="relative rounded-3xl bg-[#14201c] p-6 border border-amber-950/40 shadow-xl overflow-hidden">
            {/* Background Christmas Ribbon Accent */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-radial from-red-600/10 via-transparent to-transparent pointer-events-none" />

            {/* Circular Progress Indicator on top of Beer Image */}
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-800/60">
              <div className="flex items-center gap-3">
                {/* SVG Circular Progress Ring */}
                <div className="relative flex items-center justify-center w-11 h-11 shrink-0">
                  <svg className="w-11 h-11 -rotate-90" viewBox="0 0 44 44">
                    <circle
                      cx="22"
                      cy="22"
                      r="18"
                      fill="none"
                      stroke="rgba(255, 255, 255, 0.1)"
                      strokeWidth="3.5"
                    />
                    <circle
                      cx="22"
                      cy="22"
                      r="18"
                      fill="none"
                      stroke={stats.isComplete ? '#10b981' : '#f59e0b'}
                      strokeWidth="3.5"
                      strokeDasharray={113.1}
                      strokeDashoffset={113.1 - (113.1 * stats.count) / stats.totalTesters}
                      strokeLinecap="round"
                      className="transition-all duration-300"
                    />
                  </svg>
                  <span className="absolute text-[11px] font-extrabold font-mono text-white">
                    {stats.count}/{stats.totalTesters}
                  </span>
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-200">
                    {stats.isComplete
                      ? 'Alla har provat!'
                      : `${stats.count} av ${stats.totalTesters} har provat`}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    {TESTERS.map((tester) => {
                      const hasRated = ratings[tester.id]?.score !== undefined;
                      return (
                        <span
                          key={tester.id}
                          title={`${tester.name}: ${
                            hasRated
                              ? userHasRated
                                ? `${ratings[tester.id]?.score?.toFixed(1)}/10`
                                : 'Har provat (betyg dolt)'
                              : 'Ej betygsatt'
                          }`}
                          className={`flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-bold transition-all ${
                            hasRated
                              ? 'text-slate-950 ring-1 ring-white/60'
                              : 'opacity-25 bg-slate-800 text-slate-400'
                          }`}
                          style={{ backgroundColor: hasRated ? tester.avatarColor : undefined }}
                        >
                          {tester.shortName}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              {userHasRated && stats.average !== null && (
                <div className="text-right">
                  <div className="text-[10px] text-slate-400 uppercase tracking-wider font-medium">Snitt</div>
                  <div
                    className="text-lg font-extrabold font-mono tabular-nums leading-none"
                    style={{ color: averageStyle?.color }}
                  >
                    {stats.formattedAverage}
                  </div>
                </div>
              )}
            </div>

            {/* Beer Bottle Centerpiece with spring reveal */}
            <motion.div
              initial={{ scale: 0.9, y: 10, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 360, damping: 24, delay: 0.04 }}
              className="flex justify-center py-4"
            >
              <BeerBottleIllustration
                beer={beer}
                averageScore={userHasRated ? stats.average : null}
                size="lg"
              />
            </motion.div>

            {/* Beer Metadata */}
            <div className="mt-4 border-t border-slate-800/80 pt-4">
              <div className="text-xs font-semibold text-amber-400/90 tracking-wide uppercase">
                {beer.brewery}
              </div>
              <h1 className="text-2xl font-bold text-white tracking-tight mt-1">
                {beer.name}
              </h1>

              {/* Style & ABV Clean Unboxed Metadata */}
              <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-slate-400">
                <span className="text-slate-200 font-medium">{beer.style}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-amber-300 font-semibold">{beer.abv}% ABV</span>
                {beer.origin && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-500" />
                      {beer.origin}
                    </span>
                  </>
                )}
                {beer.servingTemp && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="flex items-center gap-1">
                      <Thermometer className="w-3 h-3 text-slate-500" />
                      {beer.servingTemp}
                    </span>
                  </>
                )}
              </div>

              {/* Description Prose */}
              <p className="mt-3 text-sm text-slate-300 leading-relaxed">
                {beer.description}
              </p>

              {/* Systembolaget Link Button */}
              {beer.systembolagetUrl && (
                <div className="mt-4 pt-4 border-t border-slate-800/60">
                  <a
                    href={beer.systembolagetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-xs font-medium text-amber-400 hover:text-amber-300 transition-colors"
                  >
                    <span>Läs mer på Systembolaget</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Active Rating, Notes + Photo & Group Results (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Active Tester Rating Box */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <span>Ditt betyg</span>
                {savingState === 'saving' && (
                  <span className="text-xs font-normal text-amber-400">
                    Sparar till databasen...
                  </span>
                )}
                {(savingState === 'saved' || (hasSavedFeedback && savingState === 'idle')) && isAuthenticated && (
                  <span className="text-xs font-normal text-emerald-400">
                    Sparat i databasen
                  </span>
                )}
              </h2>

              {isAuthenticated && userHasRated && (
                <button
                  type="button"
                  onClick={() => setIsClearDialogOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-red-300 bg-slate-900/70 hover:bg-red-950/40 border border-slate-800 hover:border-red-500/40 transition-colors shrink-0"
                  title={`Rensa ditt betyg för Dag ${day}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Rensa betyg</span>
                </button>
              )}
            </div>

            {!isAuthenticated && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                <div>
                  <div className="font-semibold text-amber-300">
                    Logga in för att spara & se gruppens betyg
                  </div>
                  <div className="text-slate-300 mt-0.5">
                    Logga in med ditt användarnamn och lösenord så att {activeTester.name}s betyg synkas till den gemensamma databasen.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="shrink-0 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors disabled:opacity-60"
                >
                  {isSigningIn ? 'Loggar in...' : 'Logga in'}
                </button>
              </div>
            )}

            {/* Chromatic Rating Slider */}
            <RatingSlider
              value={sliderScore}
              onChange={handleScoreChange}
              disabled={!isAuthenticated}
              tasterName={activeTester.name}
              isSaved={userHasRated}
              savedValue={savedScore}
              hasPendingChange={hasPendingScoreChange}
              onConfirm={handleConfirmScore}
              onCancel={handleCancelScore}
              isSaving={savingState === 'saving'}
            />

            {/* Personal Tasting Notes & Photo Attachment Card */}
            <div className="rounded-2xl bg-[#14201c] p-5 border border-amber-950/40">
              <div className="text-xs font-medium uppercase tracking-wider text-slate-400 mb-3 flex items-center justify-between gap-2">
                <span>Anteckningar & Kommentar (Valfritt)</span>
                {hasSavedNotesFeedback && !hasPendingNotesOrImageChange && (
                  <span className="text-[11px] font-medium normal-case text-emerald-400">
                    Kommentar sparad
                  </span>
                )}
              </div>

              <textarea
                rows={3}
                disabled={!isAuthenticated}
                maxLength={1000}
                placeholder={`Skriv ${activeTester.name}s tankar om doft, skum, sötma eller julbordsmatchning...`}
                value={tastingNotes}
                onChange={(e) => setTastingNotes(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
              />

              {/* Hidden file input for attaching/replacing a photo */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleImageFileChange(e)}
                className="hidden"
              />

              {/* Attachment status / preview strip */}
              {pendingImageAction.type === 'set' && (
                <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-slate-950/80 border border-amber-500/35 px-3 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={pendingImageAction.dataUrl}
                      alt="Förhandsvisning"
                      className="h-9 w-9 rounded-lg object-cover border border-slate-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-amber-300 truncate">
                        Bild vald (ej sparad ännu)
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleOpenImageViewer(
                            activeTesterId,
                            activeTester.name,
                            activeTester.avatarColor,
                            activeTester.shortName,
                            tastingNotes.trim() || undefined,
                            pendingImageAction.dataUrl
                          )
                        }
                        className="text-[11px] text-slate-400 hover:text-amber-300 underline"
                      >
                        Förhandsgranska
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingImageAction({ type: 'none' })}
                    disabled={isSavingNotes}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
                    title="Ta bort vald bild"
                    aria-label="Ta bort vald bild"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {pendingImageAction.type === 'remove' && savedHasImage && (
                <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-red-950/30 border border-red-500/30 px-3 py-2 text-xs">
                  <span className="text-red-200">Bifogad bild tas bort när du sparar</span>
                  <button
                    type="button"
                    onClick={() => setPendingImageAction({ type: 'none' })}
                    disabled={isSavingNotes}
                    className="text-amber-300 hover:text-amber-200 font-semibold shrink-0"
                  >
                    Behåll
                  </button>
                </div>
              )}

              {pendingImageAction.type === 'none' && savedHasImage && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2">
                  <div className="flex items-center gap-2 text-xs text-slate-300 min-w-0">
                    <ImageIcon className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="truncate font-medium">Bild bifogad</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenImageViewer(
                          activeTesterId,
                          activeTester.name,
                          activeTester.avatarColor,
                          activeTester.shortName,
                          savedNotes || undefined
                        )
                      }
                      className="text-xs font-medium text-amber-300 hover:text-amber-200 transition-colors"
                    >
                      Visa
                    </button>
                    <span className="text-slate-700" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setPendingImageAction({ type: 'remove' })}
                      disabled={isSavingNotes}
                      className="text-xs font-medium text-slate-400 hover:text-red-300 transition-colors"
                    >
                      Ta bort
                    </button>
                  </div>
                </div>
              )}

              {imageError && (
                <div className="mt-3 flex items-start gap-2 rounded-xl bg-red-950/40 border border-red-500/35 px-3 py-2 text-xs text-red-200">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{imageError}</span>
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!isAuthenticated || !userHasRated || isCompressingImage || isSavingNotes}
                  title={
                    userHasRated
                      ? 'Bifoga eller byt bild till din kommentar'
                      : 'Bekräfta ditt betyg först för att kunna bifoga en bild'
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-900 text-slate-200 border border-slate-700/80 hover:border-amber-500/50 hover:text-amber-300 hover:bg-slate-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isCompressingImage ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  <span>
                    {isCompressingImage
                      ? 'Bearbetar bild...'
                      : savedHasImage || pendingImageAction.type === 'set'
                      ? 'Byt bild'
                      : 'Bifoga bild'}
                  </span>
                </button>

                <div className="flex items-center gap-2 ml-auto">
                  {userHasRated && hasPendingNotesOrImageChange && (
                    <button
                      type="button"
                      onClick={handleCancelNotes}
                      disabled={isSavingNotes || savingState === 'saving'}
                      className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold bg-slate-900 text-slate-300 border border-slate-700/80 hover:bg-slate-800 hover:text-white transition-colors disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Ångra</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSaveNotes()}
                    disabled={
                      !isAuthenticated ||
                      !userHasRated ||
                      !hasPendingNotesOrImageChange ||
                      isCompressingImage ||
                      isSavingNotes ||
                      savingState === 'saving'
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isSavingNotes ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    )}
                    <span>{isSavingNotes ? 'Sparar...' : 'Spara kommentar'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Group Results for Day */}
          <div className="rounded-2xl bg-[#14201c] p-5 border border-amber-950/40 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>Resultat för Dag {day}</span>
              </h3>
              {userHasRated && stats.average !== null && (
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xs text-slate-400 uppercase font-medium">Snitt:</span>
                  <span
                    className="text-2xl font-extrabold font-mono tabular-nums"
                    style={{ color: averageStyle?.color }}
                  >
                    {stats.formattedAverage}
                  </span>
                  <span className="text-xs text-slate-500">/ 10.0</span>
                </div>
              )}
            </div>

            {!userHasRated && (
              <p className="text-xs text-slate-400">
                Sätt ditt betyg ovan för att se snittet och vad övriga i gruppen tyckte.
              </p>
            )}

            <div className="space-y-3">
              {TESTERS.map((tester) => {
                const rating = ratings[tester.id];
                const hasRated = rating !== undefined && typeof rating.score === 'number';
                const testerScoreStyle = hasRated && userHasRated ? getScoreStyle(rating.score) : null;
                const testerReplies = replies[tester.id] || [];
                const isReplyBoxOpen = openReplyBoxFor === tester.id;
                const replyDraft = replyDrafts[tester.id] || '';
                const isSubmittingThisReply = submittingReplyFor === tester.id;

                return (
                  <div
                    key={tester.id}
                    className="p-3.5 rounded-xl bg-slate-950/50 border border-slate-800/80"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-slate-950 mt-0.5"
                          style={{ backgroundColor: tester.avatarColor }}
                        >
                          {tester.shortName}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-sm text-slate-200 flex items-center gap-2">
                            <span>{tester.name}</span>
                            {tester.id === activeTesterId && (
                              <span className="text-[10px] text-amber-400 uppercase tracking-wider font-normal">
                                (du)
                              </span>
                            )}
                          </div>
                          {userHasRated && rating?.notes?.trim() && (
                            <div className="text-xs text-slate-300 italic mt-1 whitespace-pre-wrap break-words leading-relaxed">
                              {rating.notes.trim()}
                            </div>
                          )}
                          {userHasRated && hasRated && (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              {rating?.hasImage && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleOpenImageViewer(
                                      tester.id,
                                      tester.name,
                                      tester.avatarColor,
                                      tester.shortName,
                                      rating.notes?.trim() || undefined
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 hover:border-amber-400/50 px-2.5 py-1 text-xs font-medium text-amber-300 transition-colors"
                                >
                                  <ImageIcon className="w-3.5 h-3.5" />
                                  <span>Visa bild</span>
                                </button>
                              )}
                              {isAuthenticated && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenReplyBoxFor((prev) =>
                                      prev === tester.id ? null : tester.id
                                    )
                                  }
                                  className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                                    isReplyBoxOpen
                                      ? 'bg-slate-800 text-amber-300'
                                      : 'text-slate-400 hover:text-amber-300 hover:bg-slate-900/80'
                                  }`}
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  <span>
                                    {isReplyBoxOpen
                                      ? 'Avbryt svar'
                                      : testerReplies.length > 0
                                      ? `Svara (${testerReplies.length})`
                                      : 'Svara'}
                                  </span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        {hasRated ? (
                          userHasRated ? (
                            <div className="flex items-baseline gap-1">
                              <span
                                className="text-xl font-bold font-mono tabular-nums"
                                style={{ color: testerScoreStyle?.color }}
                              >
                                {rating.score.toFixed(1)}
                              </span>
                              <span className="text-xs text-slate-500 font-mono">/10</span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 italic">Dold</span>
                          )
                        ) : (
                          <span className="text-xs text-slate-500 italic">Ej provat än</span>
                        )}
                      </div>
                    </div>

                    {/* Threaded Replies List */}
                    {userHasRated && hasRated && testerReplies.length > 0 && (
                      <div className="mt-3 ml-3.5 sm:ml-4 border-l-2 border-amber-500/25 pl-3.5 space-y-2.5">
                        {testerReplies.map((reply) => {
                          const replyAuthor =
                            TESTERS.find((t) => t.id === reply.authorTesterId) || TESTERS[0];
                          const canDelete = reply.authorUid === activeUserUid;
                          const isDeletingThis = deletingReplyId === reply.id;

                          return (
                            <div
                              key={reply.id}
                              className="rounded-xl bg-slate-900/65 border border-slate-800/70 px-3 py-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-slate-950"
                                    style={{ backgroundColor: replyAuthor.avatarColor }}
                                  >
                                    {replyAuthor.shortName}
                                  </span>
                                  <span className="text-xs font-semibold text-slate-200 truncate">
                                    {replyAuthor.name}
                                  </span>
                                  <span className="text-[11px] text-slate-500 shrink-0">
                                    {formatReplyTimestamp(reply.createdAt)}
                                  </span>
                                </div>
                                {canDelete && (
                                  <button
                                    type="button"
                                    disabled={isDeletingThis}
                                    onClick={() => void handleRemoveReply(reply.id)}
                                    title="Ta bort svar"
                                    aria-label="Ta bort svar"
                                    className="p-1 rounded-md text-slate-500 hover:text-red-400 hover:bg-red-950/30 transition-colors disabled:opacity-40 shrink-0"
                                  >
                                    {isDeletingThis ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-3 h-3" />
                                    )}
                                  </button>
                                )}
                              </div>
                              <p className="mt-1 pl-7 text-xs text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
                                {reply.text}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Inline Reply Composer */}
                    {userHasRated && hasRated && isReplyBoxOpen && (
                      <div className="mt-3 ml-3.5 sm:ml-4 border-l-2 border-amber-500/45 pl-3.5">
                        <textarea
                          rows={2}
                          autoFocus
                          maxLength={500}
                          disabled={isSubmittingThisReply}
                          placeholder={`Skriv ett svar till ${tester.name}...`}
                          value={replyDraft}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [tester.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                              e.preventDefault();
                              void handleSubmitReply(tester.id);
                            } else if (e.key === 'Escape') {
                              setOpenReplyBoxFor(null);
                            }
                          }}
                          className="w-full rounded-xl bg-slate-950 border border-slate-700/80 px-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/60 disabled:opacity-50"
                        />
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            {replyDraft.length > 350 ? `${replyDraft.length}/500` : ''}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isSubmittingThisReply}
                              onClick={() => setOpenReplyBoxFor(null)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                            >
                              Avbryt
                            </button>
                            <button
                              type="button"
                              disabled={!replyDraft.trim() || isSubmittingThisReply}
                              onClick={() => void handleSubmitReply(tester.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {isSubmittingThisReply ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Send className="w-3 h-3" />
                              )}
                              <span>{isSubmittingThisReply ? 'Skickar...' : 'Skicka'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Clear Rating Confirmation Dialog */}
      {isClearDialogOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
            onClick={() => !isClearing && setIsClearDialogOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-rating-dialog-title"
          >
            <div
              className="relative w-full max-w-sm rounded-3xl bg-[#14201c] p-6 border border-amber-950/60 shadow-2xl text-slate-200 my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                disabled={isClearing}
                onClick={() => setIsClearDialogOpen(false)}
                className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
                aria-label="Stäng"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-red-500/15 text-red-400 border border-red-500/30 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </span>
                <div>
                  <h2 id="clear-rating-dialog-title" className="text-lg font-bold text-white font-cinzel">
                    Rensa betyg?
                  </h2>
                  <p className="text-xs text-slate-400">
                    Dag {day} · {beer.name}
                  </p>
                </div>
              </div>

              <p className="text-sm text-slate-300 mb-6 leading-relaxed">
                Ditt betyg ({userCurrentRating?.score.toFixed(1)}/10), kommentar och eventuell bild för den här dagen tas bort från databasen.
              </p>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isClearing}
                  onClick={() => setIsClearDialogOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-slate-300 border border-slate-700/80 hover:bg-slate-800 hover:text-white transition-colors disabled:opacity-50"
                >
                  Avbryt
                </button>
                <button
                  type="button"
                  disabled={isClearing}
                  onClick={() => void handleConfirmClear()}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-500 transition-colors shadow-md disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isClearing ? 'Rensar...' : 'Rensa betyg'}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Expanded Comment Photo Lightbox Modal */}
      {viewerState &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm overflow-y-auto"
            onClick={() => setViewerState(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="image-viewer-title"
          >
            <div
              className="relative w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-3xl bg-[#14201c] p-5 border border-amber-950/60 shadow-2xl text-slate-200 my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-slate-950"
                    style={{ backgroundColor: viewerState.avatarColor }}
                  >
                    {viewerState.shortName}
                  </span>
                  <div className="min-w-0">
                    <h2 id="image-viewer-title" className="text-base font-bold text-white truncate">
                      {viewerState.testerName}
                    </h2>
                    <p className="text-xs text-slate-400 truncate">
                      Dag {day} · {beer.name}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewerState(null)}
                  className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
                  aria-label="Stäng"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-center min-h-[200px] rounded-2xl bg-slate-950/80 border border-slate-800/80 overflow-hidden">
                {viewerState.isLoading ? (
                  <div className="flex items-center gap-2 text-xs text-amber-300 py-12">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Laddar bild...</span>
                  </div>
                ) : viewerState.error ? (
                  <div className="flex items-center gap-2 text-xs text-red-300 px-4 py-12 text-center">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{viewerState.error}</span>
                  </div>
                ) : viewerState.src ? (
                  <img
                    src={viewerState.src}
                    alt={`Bifogad bild av ${viewerState.testerName} för ${beer.name}`}
                    className="max-h-[68dvh] w-auto max-w-full object-contain"
                  />
                ) : null}
              </div>

              {viewerState.notes && (
                <p className="mt-3 text-xs text-slate-300 italic whitespace-pre-wrap break-words leading-relaxed">
                  {viewerState.notes}
                </p>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
