import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Sparkles,
  Crown,
  ThumbsDown,
  RefreshCw,
  ExternalLink,
  Beer,
  AlertCircle,
  ChevronRight,
} from 'lucide-react';
import { BeerDay, CalendarRatings, TesterId } from '../types.ts';
import { TESTERS } from '../data/initialBeers.ts';
import {
  SystembolagetRecommendation,
  TASTE_PROFILE_CONFIGS,
} from '../data/tasteProfiles.ts';
import { getScoreStyle } from '../utils/colors.ts';
import { BeerBottleIllustration } from './BeerBottleIllustration.tsx';

interface TasteProfileViewProps {
  beers: BeerDay[];
  ratings: CalendarRatings;
  activeTesterId: TesterId;
  onSelectDay: (day: number) => void;
}

function pickRandomRecommendations(
  pool: SystembolagetRecommendation[],
  count: number,
  previousIds: string[] = []
): SystembolagetRecommendation[] {
  if (pool.length === 0) return [];
  const targetCount = Math.min(count, pool.length);

  const shuffle = (items: SystembolagetRecommendation[]) => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const prevKey = [...previousIds].sort().join('|');
  let picked = shuffle(pool).slice(0, targetCount);

  // When pool has more items than targetCount, retry a few times so refresh produces a new combination
  if (pool.length > targetCount && prevKey) {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const nextKey = [...picked.map((p) => p.id)].sort().join('|');
      if (nextKey !== prevKey) break;
      picked = shuffle(pool).slice(0, targetCount);
    }
  } else if (pool.length === targetCount && previousIds.length === targetCount) {
    // Rotate order so even a 3-item pool visibly responds to refresh
    const prevOrder = previousIds.join('|');
    for (let attempt = 0; attempt < 6; attempt += 1) {
      if (picked.map((p) => p.id).join('|') !== prevOrder) break;
      picked = shuffle(pool);
    }
  }

  return picked;
}

export const TasteProfileView: React.FC<TasteProfileViewProps> = ({
  beers,
  ratings,
  activeTesterId,
  onSelectDay,
}) => {
  const activeTester = TESTERS.find((t) => t.id === activeTesterId) || TESTERS[0];
  const profileConfig = TASTE_PROFILE_CONFIGS[activeTesterId];

  const [displayedTips, setDisplayedTips] = useState<SystembolagetRecommendation[]>(() =>
    pickRandomRecommendations(profileConfig.pool, 3)
  );
  const [isSpinning, setIsSpinning] = useState(false);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Reset recommendations when active tester changes
  useEffect(() => {
    setDisplayedTips(pickRandomRecommendations(TASTE_PROFILE_CONFIGS[activeTesterId].pool, 3));
    setRefreshNote(null);
  }, [activeTesterId]);

  const handleRefreshTips = useCallback(() => {
    setIsSpinning(true);
    setDisplayedTips((prev) =>
      pickRandomRecommendations(
        profileConfig.pool,
        3,
        prev.map((item) => item.id)
      )
    );
    if (profileConfig.refreshNotice) {
      setRefreshNote(profileConfig.refreshNotice);
    } else {
      setRefreshNote(null);
    }
    setTimeout(() => setIsSpinning(false), 350);
  }, [profileConfig]);

  // Compute personal stats (average, best beer, worst beer)
  const personalStats = useMemo(() => {
    const ratedEntries: { beer: BeerDay; score: number }[] = [];
    for (const beer of beers) {
      const score = ratings[beer.day]?.[activeTesterId]?.score;
      if (typeof score === 'number') {
        ratedEntries.push({ beer, score });
      }
    }

    if (ratedEntries.length === 0) {
      return {
        count: 0,
        average: null as number | null,
        best: null as { beer: BeerDay; score: number } | null,
        worst: null as { beer: BeerDay; score: number } | null,
      };
    }

    const sum = ratedEntries.reduce((acc, item) => acc + item.score, 0);
    const average = sum / ratedEntries.length;

    const sortedDesc = [...ratedEntries].sort(
      (a, b) => b.score - a.score || a.beer.day - b.beer.day
    );
    const sortedAsc = [...ratedEntries].sort(
      (a, b) => a.score - b.score || a.beer.day - b.beer.day
    );

    return {
      count: ratedEntries.length,
      average,
      best: sortedDesc[0],
      worst: ratedEntries.length >= 2 ? sortedAsc[0] : null,
    };
  }, [beers, ratings, activeTesterId]);

  const avgStyle = personalStats.average !== null ? getScoreStyle(personalStats.average) : null;
  const bestStyle = personalStats.best ? getScoreStyle(personalStats.best.score) : null;
  const worstStyle = personalStats.worst ? getScoreStyle(personalStats.worst.score) : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div className="flex items-center gap-3.5">
          <span
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-base font-extrabold text-slate-950 shadow-md"
            style={{ backgroundColor: activeTester.avatarColor }}
          >
            {activeTester.shortName}
          </span>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white font-cinzel tracking-tight">
              {activeTester.name}s smakprofil
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              {personalStats.count} av {beers.length} luckor betygsatta
            </p>
          </div>
        </div>
      </div>

      {/* Personal Stats Grid: Snittbetyg, Bästa öl, Sämsta öl */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-5">
        {/* Card 1: Personal Average */}
        <div className="rounded-3xl bg-[#14201c] p-6 border border-amber-950/50 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
              <Beer className="w-3.5 h-3.5" />
              <span>Ditt snittbetyg</span>
            </div>

            {personalStats.average !== null ? (
              <div className="mt-5">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="text-5xl font-extrabold font-mono tabular-nums tracking-tight"
                    style={{ color: avgStyle?.color }}
                  >
                    {personalStats.average.toFixed(2)}
                  </span>
                  <span className="text-sm text-slate-500 font-mono">/ 10</span>
                </div>
                <p className="mt-2 text-xs font-medium text-slate-300">{avgStyle?.label}</p>
              </div>
            ) : (
              <div className="mt-5 text-sm text-slate-400">
                Du har inte satt något betyg än.
              </div>
            )}
          </div>

          <div className="mt-6">
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
              <span>Kalenderframsteg</span>
              <span className="font-mono tabular-nums">
                {personalStats.count}/{beers.length}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, (personalStats.count / beers.length) * 100)}%`,
                  backgroundColor: avgStyle?.color ?? '#f59e0b',
                }}
              />
            </div>
          </div>
        </div>

        {/* Card 2: Best Beer */}
        <div
          onClick={() => personalStats.best && onSelectDay(personalStats.best.beer.day)}
          role={personalStats.best ? 'button' : undefined}
          tabIndex={personalStats.best ? 0 : undefined}
          onKeyDown={(e) =>
            e.key === 'Enter' && personalStats.best && onSelectDay(personalStats.best.beer.day)
          }
          className={`rounded-3xl bg-[#14201c] p-6 border border-amber-500/35 shadow-xl flex flex-col justify-between transition-all ${
            personalStats.best
              ? 'cursor-pointer hover:border-amber-400/70 group'
              : 'opacity-80'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
              <Crown className="w-3.5 h-3.5" />
              <span>Din bästa öl</span>
            </div>
            {personalStats.best && (
              <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-amber-400 transition-colors" />
            )}
          </div>

          {personalStats.best ? (
            <div className="mt-4 flex items-center gap-4">
              <div className="shrink-0">
                <BeerBottleIllustration beer={personalStats.best.beer} size="sm" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase text-amber-400/90">
                  Dag {personalStats.best.beer.day} · {personalStats.best.beer.brewery}
                </div>
                <h2 className="text-base font-bold text-white group-hover:text-amber-300 transition-colors line-clamp-2 mt-0.5">
                  {personalStats.best.beer.name}
                </h2>
                <div className="mt-2 inline-flex items-baseline gap-1">
                  <span
                    className="text-2xl font-extrabold font-mono tabular-nums"
                    style={{ color: bestStyle?.color }}
                  >
                    {personalStats.best.score.toFixed(1)}
                  </span>
                  <span className="text-xs text-slate-500 font-mono">/10</span>
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-5 text-sm text-slate-400">
              Betygsätt din första öl för att se din favorit här.
            </p>
          )}
        </div>

        {/* Card 3: Worst Beer */}
        <div
          onClick={() => personalStats.worst && onSelectDay(personalStats.worst.beer.day)}
          role={personalStats.worst ? 'button' : undefined}
          tabIndex={personalStats.worst ? 0 : undefined}
          onKeyDown={(e) =>
            e.key === 'Enter' && personalStats.worst && onSelectDay(personalStats.worst.beer.day)
          }
          className={`rounded-3xl bg-[#14201c] p-6 border border-sky-900/50 shadow-xl flex flex-col justify-between transition-all ${
            personalStats.worst
              ? 'cursor-pointer hover:border-sky-400/60 group'
              : 'opacity-80'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-400">
              <ThumbsDown className="w-3.5 h-3.5" />
              <span>Din sämsta öl</span>
            </div>
            {personalStats.worst && (
              <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-sky-400 transition-colors" />
            )}
          </div>

          {personalStats.worst ? (
            <div className="mt-4 flex items-center gap-4">
              <div className="shrink-0">
                <BeerBottleIllustration beer={personalStats.worst.beer} size="sm" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase text-sky-400/90">
                  Dag {personalStats.worst.beer.day} · {personalStats.worst.beer.brewery}
                </div>
                <h2 className="text-base font-bold text-white group-hover:text-sky-300 transition-colors line-clamp-2 mt-0.5">
                  {personalStats.worst.beer.name}
                </h2>
                <div className="mt-2 inline-flex items-baseline gap-1">
                  <span
                    className="text-2xl font-extrabold font-mono tabular-nums"
                    style={{ color: worstStyle?.color }}
                  >
                    {personalStats.worst.score.toFixed(1)}
                  </span>
                  <span className="text-xs text-slate-500 font-mono">/10</span>
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-5 text-sm text-slate-400">
              {personalStats.count === 1
                ? 'Betygsätt minst två öl för att kunna jämföra din sämsta.'
                : 'Betygsätt några öl för att se bottenplaceringen här.'}
            </p>
          )}
        </div>
      </div>

      {/* Personalized Systembolaget Recommendations Section (skipped for Ingrid & Isak) */}
      {profileConfig.mode === 'insufficient-data' && (
        <section className="rounded-3xl bg-[#14201c] p-6 sm:p-7 border border-amber-500/30 shadow-xl">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0 max-w-2xl">
              <h2 className="text-lg font-bold text-white font-cinzel">
                {profileConfig.headline}
              </h2>
              {profileConfig.description && (
                <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                  {profileConfig.description}
                </p>
              )}
              {profileConfig.rhyme && (
                <blockquote className="mt-3 rounded-2xl bg-slate-950/60 border border-amber-500/25 px-5 py-4 text-sm italic text-amber-100/95 leading-relaxed space-y-1">
                  {profileConfig.rhyme.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </blockquote>
              )}
            </div>
          </div>
        </section>
      )}

      {profileConfig.mode === 'recommendations' && (
        <section className="rounded-3xl bg-[#14201c] p-6 sm:p-7 border border-amber-950/50 shadow-xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Rekommendationer från Systembolaget</span>
              </div>

              {profileConfig.headline && (
                <h2 className="text-xl font-bold text-white font-cinzel">
                  {profileConfig.headline}
                </h2>
              )}

              {profileConfig.description && (
                <p className="text-sm text-slate-300 leading-relaxed">
                  {profileConfig.description}
                </p>
              )}

              {profileConfig.rhyme && (
                <blockquote className="mt-3 rounded-2xl bg-slate-950/60 border border-amber-500/25 px-5 py-4 text-sm italic text-amber-100/95 leading-relaxed space-y-1">
                  {profileConfig.rhyme.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </blockquote>
              )}
            </div>

            <button
              type="button"
              onClick={handleRefreshTips}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition-colors shadow-md shrink-0 self-start"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSpinning ? 'animate-spin' : ''}`} />
              <span>Slumpa nya tips</span>
            </button>
          </div>

          {refreshNote && (
            <p className="text-xs font-medium text-amber-300/90 italic">
              {refreshNote}
            </p>
          )}

          {/* 3 Randomized Systembolaget Recommendation Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {displayedTips.map((item, idx) => (
              <a
                key={`${item.id}-${idx}`}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex flex-col justify-between rounded-2xl bg-slate-950/65 p-5 border border-slate-800/90 hover:border-amber-500/50 hover:bg-slate-900/80 transition-all shadow-sm"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold uppercase tracking-wider text-amber-400/90">
                      Tips #{idx + 1}
                    </span>
                    <span className="font-mono text-slate-500">{item.articleNumber}</span>
                  </div>

                  <div className="mt-3.5 flex items-center gap-3.5">
                    <div className="flex h-20 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-900/75 border border-slate-800/80 p-1.5">
                      {!failedImages[item.id] ? (
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="max-h-full max-w-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)] transition-transform duration-200 group-hover:scale-105"
                        />
                      ) : (
                        <Beer className="w-5 h-5 text-slate-600" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm sm:text-base font-bold text-white leading-snug line-clamp-2 group-hover:text-amber-300 transition-colors">
                        {item.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-400">{item.category}</p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800/70 flex items-center justify-between text-xs font-semibold text-amber-400 group-hover:text-amber-300">
                  <span>Se på Systembolaget</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </div>
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
