import React, { useState, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Thermometer,
  MapPin,
  Trash2,
  X,
} from 'lucide-react';
import { BeerDay, DayRatings, TesterId, UserRating } from '../types.ts';
import { TESTERS, FLAVOR_TAGS } from '../data/initialBeers.ts';
import { BeerBottleIllustration } from './BeerBottleIllustration.tsx';
import { RatingSlider } from './RatingSlider.tsx';
import { computeDayRatingStats, getScoreStyle } from '../utils/colors.ts';

interface DayViewProps {
  day: number;
  beer: BeerDay;
  totalDays: number;
  ratings: DayRatings;
  activeTesterId: TesterId;
  onUpdateRating: (day: number, testerId: TesterId, rating: UserRating) => void;
  onClearRating: (day: number, testerId: TesterId) => Promise<void> | void;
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
  activeTesterId,
  onUpdateRating,
  onClearRating,
  onNavigateDay,
  isAuthenticated,
  onSignIn,
  isSigningIn,
  savingState,
}) => {
  const activeTester = TESTERS.find((t) => t.id === activeTesterId) || TESTERS[0];
  const userCurrentRating = ratings[activeTesterId];
  const userHasRated = userCurrentRating !== undefined && typeof userCurrentRating.score === 'number';

  // Local state for immediate slider responsiveness
  const [sliderScore, setSliderScore] = useState<number>(userCurrentRating?.score ?? 7.0);
  const [tastingNotes, setTastingNotes] = useState<string>(userCurrentRating?.notes ?? '');
  const [selectedTags, setSelectedTags] = useState<string[]>(userCurrentRating?.flavorTags ?? []);
  const [hasSavedFeedback, setHasSavedFeedback] = useState<boolean>(false);
  const [isClearDialogOpen, setIsClearDialogOpen] = useState<boolean>(false);
  const [isClearing, setIsClearing] = useState<boolean>(false);
  const isEditingNotesRef = React.useRef<boolean>(false);

  const savedScore = userHasRated ? userCurrentRating.score : undefined;
  const savedRatedAt = userCurrentRating?.ratedAt;
  const hasPendingScoreChange =
    savedScore !== undefined && Math.abs(sliderScore - savedScore) > 0.001;

  // Sync local state only when day, active tester, or the active tester's own saved rating changes
  useEffect(() => {
    const existing = ratings[activeTesterId];
    setSliderScore(existing?.score ?? 7.0);
    setSelectedTags(existing?.flavorTags ?? []);
    if (!isEditingNotesRef.current) {
      setTastingNotes(existing?.notes ?? '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, activeTesterId, savedScore, savedRatedAt]);

  // Close clear dialog when switching day or pressing Escape
  useEffect(() => {
    setIsClearDialogOpen(false);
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

  const handleConfirmClear = async () => {
    if (!isAuthenticated || isClearing) return;
    setIsClearing(true);
    try {
      await onClearRating(day, activeTesterId);
      setSliderScore(7.0);
      setTastingNotes('');
      setSelectedTags([]);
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

  // Persist the staged score (along with current tags & notes) when explicitly confirmed
  const handleConfirmScore = () => {
    if (!isAuthenticated) return;
    const trimmedNotes = tastingNotes.trim();
    setTastingNotes(trimmedNotes);
    onUpdateRating(day, activeTesterId, {
      score: sliderScore,
      notes: trimmedNotes,
      flavorTags: selectedTags,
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

  const handleToggleTag = (tag: string) => {
    if (!isAuthenticated) return;
    const nextTags = selectedTags.includes(tag)
      ? selectedTags.filter((t) => t !== tag)
      : [...selectedTags, tag];
    setSelectedTags(nextTags);
    // Only auto-persist tags if the user has already confirmed a score for this day
    if (userHasRated && savedScore !== undefined) {
      onUpdateRating(day, activeTesterId, {
        score: savedScore,
        notes: tastingNotes.trim(),
        flavorTags: nextTags,
        ratedAt: new Date().toISOString(),
      });
    }
  };

  const handleNotesBlur = () => {
    isEditingNotesRef.current = false;
    const trimmedNotes = tastingNotes.trim();
    if (trimmedNotes !== tastingNotes) {
      setTastingNotes(trimmedNotes);
    }
    if (!isAuthenticated) return;
    // Only auto-persist notes if the user has already confirmed a score for this day
    if (userHasRated && savedScore !== undefined) {
      onUpdateRating(day, activeTesterId, {
        score: savedScore,
        notes: trimmedNotes,
        flavorTags: selectedTags,
        ratedAt: new Date().toISOString(),
      });
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {/* Top Breadcrumb & Day Stepper Bar */}
      <div className="flex items-center justify-between gap-4 mb-6">
        <button
          type="button"
          onClick={() => day > 1 && onNavigateDay(day - 1)}
          disabled={day <= 1}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#14201c] text-slate-300 hover:text-white hover:bg-slate-800 transition-colors border border-amber-950/40 disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Föregående dag</span>
          <span className="sm:hidden">Dag {Math.max(1, day - 1)}</span>
        </button>

        {/* Day Indicator */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-center">
            <span className="text-xs uppercase tracking-wider text-amber-400 font-semibold">
              December
            </span>
            <span className="text-xl sm:text-2xl font-extrabold text-white font-cinzel">
              {day}
            </span>
            <span className="text-xs text-slate-500 font-mono">/ {totalDays}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => day < totalDays && onNavigateDay(day + 1)}
          disabled={day >= totalDays}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#14201c] text-slate-300 hover:text-white hover:bg-slate-800 transition-colors border border-amber-950/40 disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <span className="hidden sm:inline">Nästa dag</span>
          <span className="sm:hidden">Dag {Math.min(totalDays, day + 1)}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Main 2-Column Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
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

            {/* Beer Bottle Centerpiece */}
            <div className="flex justify-center py-4">
              <BeerBottleIllustration
                beer={beer}
                averageScore={userHasRated ? stats.average : null}
                size="lg"
              />
            </div>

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

        {/* Right Column: Active Rating, Flavor Tags, Notes & Leaderboard (7 cols) */}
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

            {/* Optional Flavor Tags (As requested in user questionnaire) */}
            <div className="rounded-2xl bg-[#14201c] p-5 border border-amber-950/40">
              <div className="text-xs font-medium uppercase tracking-wider text-slate-400 mb-3 flex items-center justify-between">
                <span>Smaknoteringar & Karaktär (Valfritt)</span>
                <span className="text-[11px] text-slate-500 lowercase">
                  {selectedTags.length} valda
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {FLAVOR_TAGS.map((tag) => {
                  const isSelected = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={!isAuthenticated}
                      onClick={() => handleToggleTag(tag)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                        isSelected
                          ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
                          : 'bg-slate-900/80 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-800'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>

              {/* Personal Tasting Notes Text Input */}
              <div className="mt-4">
                <textarea
                  rows={2}
                  disabled={!isAuthenticated}
                  maxLength={1000}
                  placeholder={`Skriv ${activeTester.name}s tankar om doft, skum, sötma eller julbordsmatchning...`}
                  value={tastingNotes}
                  onFocus={() => {
                    isEditingNotesRef.current = true;
                  }}
                  onChange={(e) => setTastingNotes(e.target.value)}
                  onBlur={handleNotesBlur}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
                />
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

                return (
                  <div
                    key={tester.id}
                    className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-slate-950/50 border border-slate-800/80"
                  >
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
                        {userHasRated && rating?.flavorTags && rating.flavorTags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {rating.flavorTags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="text-[10px] text-slate-400 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800"
                              >
                                {tag}
                              </span>
                            ))}
                            {rating.flavorTags.length > 3 && (
                              <span className="text-[10px] text-slate-500">
                                +{rating.flavorTags.length - 3}
                              </span>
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
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Clear Rating Confirmation Dialog */}
      {isClearDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => !isClearing && setIsClearDialogOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-rating-dialog-title"
        >
          <div
            className="relative w-full max-w-sm rounded-3xl bg-[#14201c] p-6 border border-amber-950/60 shadow-2xl text-slate-200"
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
              Ditt betyg ({userCurrentRating?.score.toFixed(1)}/10), smaknoteringar och kommentarer för den här dagen tas bort från databasen.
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
                onClick={handleConfirmClear}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-500 transition-colors shadow-md disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isClearing ? 'Rensar...' : 'Rensa betyg'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
