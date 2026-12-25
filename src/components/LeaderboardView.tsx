import React, { useState, useMemo } from 'react';
import {
  Trophy,
  Crown,
  ThumbsDown,
  Users,
  ChevronRight,
  ArrowDown,
  ArrowUp,
} from 'lucide-react';
import { BeerDay, CalendarRatings, TesterId } from '../types.ts';
import { TESTERS } from '../data/initialBeers.ts';
import { computeDayRatingStats, getScoreStyle } from '../utils/colors.ts';
import { BeerBottleIllustration } from './BeerBottleIllustration.tsx';

type LeaderboardMode = 'best' | 'worst' | 'testers';
type TableSortKey = 'average' | TesterId;
type SortDirection = 'desc' | 'asc';

interface LeaderboardViewProps {
  beers: BeerDay[];
  ratings: CalendarRatings;
  activeTesterId: TesterId;
  onSelectDay: (day: number) => void;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  beers,
  ratings,
  activeTesterId,
  onSelectDay,
}) => {
  const [activeMode, setActiveMode] = useState<LeaderboardMode>('best');
  const [sortKey, setSortKey] = useState<TableSortKey>('average');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');

  const handleToggleSort = (key: TableSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  // Compute stats for all beers
  const beerStatsList = useMemo(() => {
    return beers.map((beer) => {
      const dayRating = ratings[beer.day] || {};
      const stats = computeDayRatingStats(dayRating);
      const userHasRated = typeof dayRating[activeTesterId]?.score === 'number';
      return {
        beer,
        dayRating,
        stats,
        userHasRated,
      };
    });
  }, [beers, ratings, activeTesterId]);

  // All beers sorted permanently by descending average score (unrated by current user stay below & sorted by day so hidden scores never leak)
  const sortedBeersDesc = useMemo(() => {
    const list = [...beerStatsList];
    list.sort((a, b) => {
      if (a.userHasRated !== b.userHasRated) {
        return a.userHasRated ? -1 : 1;
      }
      if (!a.userHasRated && !b.userHasRated) {
        return a.beer.day - b.beer.day;
      }
      const avgA = a.stats.average ?? -1;
      const avgB = b.stats.average ?? -1;
      if (avgB !== avgA) return avgB - avgA;
      if (b.stats.count !== a.stats.count) return b.stats.count - a.stats.count;
      return a.beer.day - b.beer.day;
    });
    return list;
  }, [beerStatsList]);

  // Table beers sorted by selected column (Snitt or a specific tester) and direction
  const tableBeers = useMemo(() => {
    const list = [...beerStatsList];
    list.sort((a, b) => {
      // Keep beers the current user hasn't rated at the bottom in day order so hidden scores never leak
      if (a.userHasRated !== b.userHasRated) {
        return a.userHasRated ? -1 : 1;
      }
      if (!a.userHasRated && !b.userHasRated) {
        return a.beer.day - b.beer.day;
      }

      if (sortKey === 'average') {
        const avgA = a.stats.average;
        const avgB = b.stats.average;
        if (avgA === null && avgB === null) return a.beer.day - b.beer.day;
        if (avgA === null) return 1;
        if (avgB === null) return -1;
        if (avgA !== avgB) {
          return sortDir === 'desc' ? avgB - avgA : avgA - avgB;
        }
        if (b.stats.count !== a.stats.count) return b.stats.count - a.stats.count;
        return a.beer.day - b.beer.day;
      }

      // Sorting by a specific tester's score
      const scoreA = a.dayRating[sortKey]?.score;
      const scoreB = b.dayRating[sortKey]?.score;
      const hasA = typeof scoreA === 'number';
      const hasB = typeof scoreB === 'number';

      // Always keep beers this tester hasn't rated below beers they have rated
      if (hasA !== hasB) {
        return hasA ? -1 : 1;
      }
      if (hasA && hasB && scoreA !== scoreB) {
        return sortDir === 'desc' ? scoreB - scoreA : scoreA - scoreB;
      }

      // Tie-break by overall average descending, then day
      const avgA = a.stats.average ?? -1;
      const avgB = b.stats.average ?? -1;
      if (avgB !== avgA) return avgB - avgA;
      return a.beer.day - b.beer.day;
    });
    return list;
  }, [beerStatsList, sortKey, sortDir]);

  const activeSortTester = sortKey === 'average' ? null : TESTERS.find((t) => t.id === sortKey) ?? null;

  // Rated beers by descending average (for Topp 3 bästa)
  const ratedBeersDesc = useMemo(
    () => sortedBeersDesc.filter((item) => item.userHasRated && item.stats.average !== null),
    [sortedBeersDesc]
  );

  // Rated beers by ascending average (for Topp 3 sämsta)
  const ratedBeersAsc = useMemo(() => {
    const list = [...ratedBeersDesc];
    list.sort((a, b) => {
      const avgA = a.stats.average ?? 99;
      const avgB = b.stats.average ?? 99;
      if (avgA !== avgB) return avgA - avgB;
      if (b.stats.count !== a.stats.count) return b.stats.count - a.stats.count;
      return a.beer.day - b.beer.day;
    });
    return list;
  }, [ratedBeersDesc]);

  // Average score per tester sorted descending
  const testerLeaderboard = useMemo(() => {
    return TESTERS.map((tester) => {
      let sum = 0;
      let count = 0;
      let highest: number | null = null;
      let lowest: number | null = null;

      for (const beer of beers) {
        const score = ratings[beer.day]?.[tester.id]?.score;
        if (typeof score === 'number') {
          sum += score;
          count += 1;
          highest = highest === null ? score : Math.max(highest, score);
          lowest = lowest === null ? score : Math.min(lowest, score);
        }
      }

      const average = count > 0 ? sum / count : null;
      return {
        tester,
        count,
        average,
        highest,
        lowest,
      };
    }).sort((a, b) => {
      if (a.average === null && b.average === null) return a.tester.name.localeCompare(b.tester.name);
      if (a.average === null) return 1;
      if (b.average === null) return -1;
      if (b.average !== a.average) return b.average - a.average;
      return b.count - a.count;
    });
  }, [beers, ratings]);

  const top1 = ratedBeersDesc[0];
  const top2 = ratedBeersDesc[1];
  const top3 = ratedBeersDesc[2];

  const worst1 = ratedBeersAsc[0];
  const worst2 = ratedBeersAsc[1];
  const worst3 = ratedBeersAsc[2];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* View Mode Switcher */}
      <div className="flex flex-col items-center gap-4 mb-10">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 text-xs font-semibold uppercase tracking-wider">
          <Trophy className="w-3.5 h-3.5" />
          Julens Stora Topplista
        </div>

        <div
          role="tablist"
          aria-label="Välj vy i topplistan"
          className="inline-flex flex-wrap justify-center items-center gap-1.5 p-1.5 rounded-2xl bg-[#14201c] border border-amber-950/50 shadow-lg"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'best'}
            onClick={() => setActiveMode('best')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all whitespace-nowrap ${
              activeMode === 'best'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Topp 3 bästa</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'worst'}
            onClick={() => setActiveMode('worst')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all whitespace-nowrap ${
              activeMode === 'worst'
                ? 'bg-sky-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
            }`}
          >
            <ThumbsDown className="w-3.5 h-3.5" />
            <span>Topp 3 sämsta</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'testers'}
            onClick={() => setActiveMode('testers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all whitespace-nowrap ${
              activeMode === 'testers'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Snitt per användare</span>
          </button>
        </div>
      </div>

      {/* Selected Mode Content */}
      {activeMode === 'best' && (
        ratedBeersDesc.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6 mb-12 items-end max-w-4xl mx-auto">
            {/* Silver - 2nd Place */}
            {top2 ? (
              <div
                onClick={() => onSelectDay(top2.beer.day)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelectDay(top2.beer.day)}
                className="order-2 md:order-1 rounded-2xl bg-[#14201c] p-5 border border-slate-700/60 hover:border-slate-400 transition-all cursor-pointer text-center relative shadow-xl"
              >
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 flex h-7 w-7 items-center justify-center rounded-full bg-slate-300 text-slate-950 font-bold text-xs shadow-md">
                  2
                </div>
                <div className="flex justify-center pt-2">
                  <BeerBottleIllustration beer={top2.beer} size="sm" />
                </div>
                <div className="mt-3">
                  <span className="text-[11px] text-amber-400 uppercase font-semibold">
                    Dag {top2.beer.day} · {top2.beer.brewery}
                  </span>
                  <h3 className="text-base font-bold text-white line-clamp-1">{top2.beer.name}</h3>
                  <div className="text-2xl font-extrabold text-slate-200 font-mono mt-1">
                    {top2.stats.formattedAverage} <span className="text-xs text-slate-500">/10</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="order-2 md:order-1 p-6 text-center text-slate-600 border border-dashed border-slate-800 rounded-2xl text-xs">
                2:a plats ledig
              </div>
            )}

            {/* Gold - 1st Place Champion */}
            {top1 && (
              <div
                onClick={() => onSelectDay(top1.beer.day)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelectDay(top1.beer.day)}
                className="order-1 md:order-2 rounded-2xl bg-gradient-to-b from-amber-950/40 via-[#14201c] to-[#14201c] p-6 border-2 border-amber-500/60 hover:border-amber-400 transition-all cursor-pointer text-center relative shadow-2xl md:scale-105 z-10"
              >
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 flex items-center justify-center gap-1 px-3 py-1 rounded-full bg-gradient-to-r from-amber-400 to-amber-600 text-slate-950 font-extrabold text-xs shadow-lg whitespace-nowrap">
                  <Crown className="w-3.5 h-3.5 fill-current" />
                  <span>1:a plats</span>
                </div>
                <div className="flex justify-center pt-3">
                  <BeerBottleIllustration beer={top1.beer} size="md" />
                </div>
                <div className="mt-3">
                  <span className="text-xs text-amber-300 uppercase font-bold tracking-wider">
                    Dag {top1.beer.day} · {top1.beer.brewery}
                  </span>
                  <h2 className="text-lg font-bold text-white line-clamp-1">{top1.beer.name}</h2>
                  <div className="text-3xl font-extrabold text-amber-400 font-mono mt-1">
                    {top1.stats.formattedAverage} <span className="text-xs text-slate-500">/10</span>
                  </div>
                  <div className="text-[11px] text-emerald-400 mt-1 font-medium">
                    {top1.stats.count}/{top1.stats.totalTesters} provsmakare har satt betyg
                  </div>
                </div>
              </div>
            )}

            {/* Bronze - 3rd Place */}
            {top3 ? (
              <div
                onClick={() => onSelectDay(top3.beer.day)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelectDay(top3.beer.day)}
                className="order-3 rounded-2xl bg-[#14201c] p-5 border border-amber-900/40 hover:border-amber-700 transition-all cursor-pointer text-center relative shadow-xl"
              >
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 flex h-7 w-7 items-center justify-center rounded-full bg-amber-700 text-white font-bold text-xs shadow-md">
                  3
                </div>
                <div className="flex justify-center pt-2">
                  <BeerBottleIllustration beer={top3.beer} size="sm" />
                </div>
                <div className="mt-3">
                  <span className="text-[11px] text-amber-400 uppercase font-semibold">
                    Dag {top3.beer.day} · {top3.beer.brewery}
                  </span>
                  <h3 className="text-base font-bold text-white line-clamp-1">{top3.beer.name}</h3>
                  <div className="text-2xl font-extrabold text-amber-600 font-mono mt-1">
                    {top3.stats.formattedAverage} <span className="text-xs text-slate-500">/10</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="order-3 p-6 text-center text-slate-600 border border-dashed border-slate-800 rounded-2xl text-xs">
                3:e plats ledig
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-md mx-auto mb-12 p-6 rounded-2xl bg-[#14201c] border border-slate-800 text-center text-slate-400 text-sm">
            Du har inte betygsatt några öl än! Öppna Dagens lucka eller Kalendern för att sätta ditt första betyg och avslöja topplistan.
          </div>
        )
      )}

      {activeMode === 'worst' && (
        ratedBeersAsc.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6 mb-12 items-end max-w-4xl mx-auto">
            {/* 2nd Worst */}
            {worst2 ? (
              <div
                onClick={() => onSelectDay(worst2.beer.day)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelectDay(worst2.beer.day)}
                className="order-2 md:order-1 rounded-2xl bg-[#14201c] p-5 border border-sky-900/50 hover:border-sky-500/60 transition-all cursor-pointer text-center relative shadow-xl"
              >
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 flex h-7 w-7 items-center justify-center rounded-full bg-sky-700 text-white font-bold text-xs shadow-md">
                  2
                </div>
                <div className="flex justify-center pt-2">
                  <BeerBottleIllustration beer={worst2.beer} size="sm" />
                </div>
                <div className="mt-3">
                  <span className="text-[11px] text-sky-400 uppercase font-semibold">
                    Dag {worst2.beer.day} · {worst2.beer.brewery}
                  </span>
                  <h3 className="text-base font-bold text-white line-clamp-1">{worst2.beer.name}</h3>
                  <div className="text-2xl font-extrabold text-sky-300 font-mono mt-1">
                    {worst2.stats.formattedAverage} <span className="text-xs text-slate-500">/10</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="order-2 md:order-1 p-6 text-center text-slate-600 border border-dashed border-slate-800 rounded-2xl text-xs">
                2:a bottenplats ledig
              </div>
            )}

            {/* 1st Worst */}
            {worst1 && (
              <div
                onClick={() => onSelectDay(worst1.beer.day)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelectDay(worst1.beer.day)}
                className="order-1 md:order-2 rounded-2xl bg-gradient-to-b from-sky-950/45 via-[#14201c] to-[#14201c] p-6 border-2 border-sky-500/60 hover:border-sky-400 transition-all cursor-pointer text-center relative shadow-2xl md:scale-105 z-10"
              >
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 flex items-center justify-center gap-1 px-3 py-1 rounded-full bg-gradient-to-r from-sky-400 to-sky-600 text-slate-950 font-extrabold text-xs shadow-lg whitespace-nowrap">
                  <ThumbsDown className="w-3.5 h-3.5" />
                  <span>Lägst betyg</span>
                </div>
                <div className="flex justify-center pt-3">
                  <BeerBottleIllustration beer={worst1.beer} size="md" />
                </div>
                <div className="mt-3">
                  <span className="text-xs text-sky-300 uppercase font-bold tracking-wider">
                    Dag {worst1.beer.day} · {worst1.beer.brewery}
                  </span>
                  <h2 className="text-lg font-bold text-white line-clamp-1">{worst1.beer.name}</h2>
                  <div className="text-3xl font-extrabold text-sky-400 font-mono mt-1">
                    {worst1.stats.formattedAverage} <span className="text-xs text-slate-500">/10</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-medium">
                    {worst1.stats.count}/{worst1.stats.totalTesters} provsmakare har satt betyg
                  </div>
                </div>
              </div>
            )}

            {/* 3rd Worst */}
            {worst3 ? (
              <div
                onClick={() => onSelectDay(worst3.beer.day)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onSelectDay(worst3.beer.day)}
                className="order-3 rounded-2xl bg-[#14201c] p-5 border border-slate-800 hover:border-sky-700/70 transition-all cursor-pointer text-center relative shadow-xl"
              >
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 flex h-7 w-7 items-center justify-center rounded-full bg-slate-700 text-slate-200 font-bold text-xs shadow-md">
                  3
                </div>
                <div className="flex justify-center pt-2">
                  <BeerBottleIllustration beer={worst3.beer} size="sm" />
                </div>
                <div className="mt-3">
                  <span className="text-[11px] text-sky-400 uppercase font-semibold">
                    Dag {worst3.beer.day} · {worst3.beer.brewery}
                  </span>
                  <h3 className="text-base font-bold text-white line-clamp-1">{worst3.beer.name}</h3>
                  <div className="text-2xl font-extrabold text-sky-400/80 font-mono mt-1">
                    {worst3.stats.formattedAverage} <span className="text-xs text-slate-500">/10</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="order-3 p-6 text-center text-slate-600 border border-dashed border-slate-800 rounded-2xl text-xs">
                3:e bottenplats ledig
              </div>
            )}
          </div>
        ) : (
          <div className="max-w-md mx-auto mb-12 p-6 rounded-2xl bg-[#14201c] border border-slate-800 text-center text-slate-400 text-sm">
            Du har inte betygsatt några öl än! Öppna Dagens lucka eller Kalendern för att sätta ditt första betyg och avslöja bottenlistan.
          </div>
        )
      )}

      {activeMode === 'testers' && (
        <div className="max-w-3xl mx-auto mb-12 rounded-2xl bg-[#14201c] border border-amber-950/40 shadow-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-2 bg-slate-950/40">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-bold text-white">Snittbetyg per användare</h2>
            </div>
            <span className="text-xs text-slate-400">Högst till lägst</span>
          </div>

          <div className="divide-y divide-slate-800/60">
            {testerLeaderboard.map((entry, idx) => {
              const { tester, count, average } = entry;
              const style = average !== null ? getScoreStyle(average) : null;
              const barPercent = average !== null ? Math.min(100, Math.max(0, (average / 10) * 100)) : 0;

              return (
                <div
                  key={tester.id}
                  className="px-5 py-4 flex items-center gap-4 hover:bg-slate-800/30 transition-colors"
                >
                  {/* Rank */}
                  <div className="w-7 shrink-0 text-center font-mono tabular-nums">
                    {average === null ? (
                      <span className="text-slate-600 text-xs">–</span>
                    ) : idx === 0 ? (
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-500/20 text-amber-400 text-xs font-bold border border-amber-500/40">
                        1
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs font-semibold">#{idx + 1}</span>
                    )}
                  </div>

                  {/* Avatar & Name + Score Bar */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-slate-950 shadow-sm"
                      style={{ backgroundColor: tester.avatarColor }}
                    >
                      {tester.shortName}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-bold text-sm text-white truncate">
                            {tester.name}
                          </span>
                          {tester.id === activeTesterId && (
                            <span className="text-[10px] text-amber-400 uppercase tracking-wider font-medium shrink-0">
                              (du)
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
                          {count}/{beers.length} öl
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800/80">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${barPercent}%`,
                            backgroundColor: style?.color ?? '#475569',
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Average Score Badge */}
                  <div className="text-right shrink-0 w-16">
                    {average !== null ? (
                      <div
                        className="inline-block px-2.5 py-1 rounded-lg text-sm font-extrabold font-mono tabular-nums"
                        style={{
                          backgroundColor: style?.bgSubtle,
                          color: style?.color,
                          border: `1px solid ${style?.borderColor}`,
                        }}
                      >
                        {average.toFixed(2)}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-600 font-mono">–</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full Beer Rankings Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-base font-bold text-white">Alla öl</h2>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span>
            {activeSortTester
              ? `Sorterat efter ${
                  activeSortTester.name.endsWith('s')
                    ? activeSortTester.name
                    : `${activeSortTester.name}s`
                } betyg (${sortDir === 'desc' ? 'högst först' : 'lägst först'})`
              : `Sorterat efter ${sortDir === 'desc' ? 'fallande' : 'stigande'} snittbetyg`}
          </span>
          {(sortKey !== 'average' || sortDir !== 'desc') && (
            <button
              type="button"
              onClick={() => {
                setSortKey('average');
                setSortDir('desc');
              }}
              className="text-amber-400 hover:text-amber-300 font-semibold transition-colors"
            >
              Återställ
            </button>
          )}
        </div>
      </div>

      {/* Complete Rankings Table (sortable by Snitt or clicking any tester's name) */}
      <div className="overflow-hidden rounded-2xl bg-[#14201c] border border-amber-950/40 shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-200">
            <thead className="bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th scope="col" className="py-3.5 pl-4 pr-2 font-medium">
                  Placering
                </th>
                <th scope="col" className="py-3.5 px-3 font-medium">
                  Öl & Bryggeri
                </th>
                <th
                  scope="col"
                  aria-sort={
                    sortKey === 'average'
                      ? sortDir === 'desc'
                        ? 'descending'
                        : 'ascending'
                      : 'none'
                  }
                  className="py-3.5 px-3 font-medium text-center"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleSort('average')}
                    title="Sortera efter snittbetyg"
                    className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 uppercase tracking-wider transition-colors cursor-pointer ${
                      sortKey === 'average'
                        ? 'text-amber-300 bg-amber-500/12 font-bold'
                        : 'text-slate-400 hover:text-amber-200 hover:bg-slate-800/70'
                    }`}
                  >
                    <span>Snitt</span>
                    {sortKey === 'average' &&
                      (sortDir === 'desc' ? (
                        <ArrowDown className="w-3 h-3 text-amber-400" />
                      ) : (
                        <ArrowUp className="w-3 h-3 text-amber-400" />
                      ))}
                  </button>
                </th>
                {TESTERS.map((tester) => {
                  const isSortedByTester = sortKey === tester.id;
                  return (
                    <th
                      key={tester.id}
                      scope="col"
                      aria-sort={
                        isSortedByTester
                          ? sortDir === 'desc'
                            ? 'descending'
                            : 'ascending'
                          : 'none'
                      }
                      className="py-3.5 px-1.5 font-medium text-center"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleSort(tester.id)}
                        title={`Sortera efter ${tester.name}s betyg`}
                        className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap ${
                          isSortedByTester
                            ? 'text-amber-300 bg-amber-500/12 font-bold'
                            : 'text-slate-400 hover:text-amber-200 hover:bg-slate-800/70'
                        }`}
                      >
                        <span>{tester.name}</span>
                        {isSortedByTester &&
                          (sortDir === 'desc' ? (
                            <ArrowDown className="w-3 h-3 text-amber-400 shrink-0" />
                          ) : (
                            <ArrowUp className="w-3 h-3 text-amber-400 shrink-0" />
                          ))}
                      </button>
                    </th>
                  );
                })}
                <th scope="col" className="py-3.5 pr-4 pl-2 font-medium text-right">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-sans">
              {tableBeers.map((item, index) => {
                const { beer, dayRating, stats, userHasRated } = item;
                const scoreStyle = userHasRated && stats.average !== null ? getScoreStyle(stats.average) : null;
                const hasRelevantScore =
                  userHasRated &&
                  (sortKey === 'average'
                    ? stats.average !== null
                    : typeof dayRating[sortKey]?.score === 'number');
                const isTop3 = index < 3 && hasRelevantScore && sortDir === 'desc';

                return (
                  <tr
                    key={beer.day}
                    onClick={() => onSelectDay(beer.day)}
                    className="hover:bg-slate-800/40 transition-colors cursor-pointer group"
                  >
                    {/* Rank Number */}
                    <td className="py-4 pl-4 pr-2 font-mono tabular-nums">
                      <div className="flex items-center gap-1.5">
                        {!hasRelevantScore ? (
                          <span className="text-slate-600 font-medium pl-1.5">–</span>
                        ) : isTop3 ? (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-500/20 text-amber-400 text-xs font-bold border border-amber-500/40">
                            {index + 1}
                          </span>
                        ) : (
                          <span className="text-slate-500 font-medium pl-1.5">#{index + 1}</span>
                        )}
                      </div>
                    </td>

                    {/* Beer & Brewery */}
                    <td className="py-4 px-3">
                      <div>
                        <div className="font-bold text-white group-hover:text-amber-300 transition-colors flex items-center gap-2">
                          <span>{beer.name}</span>
                          <span className="text-[10px] text-amber-500/80 font-normal border border-amber-500/30 px-1 rounded">
                            Dag {beer.day}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {beer.brewery} · {beer.style} ({beer.abv}%)
                        </div>
                      </div>
                    </td>

                    {/* Average Score */}
                    <td
                      className={`py-4 px-3 text-center transition-colors ${
                        sortKey === 'average' ? 'bg-amber-500/[0.04]' : ''
                      }`}
                    >
                      {userHasRated && stats.average !== null ? (
                        <div
                          className="inline-block px-2.5 py-1 rounded-lg text-sm font-extrabold font-mono tabular-nums shadow-sm"
                          style={{
                            backgroundColor: scoreStyle?.bgSubtle,
                            color: scoreStyle?.color,
                            border: `1px solid ${scoreStyle?.borderColor}`,
                          }}
                        >
                          {stats.formattedAverage}
                        </div>
                      ) : stats.count > 0 ? (
                        <span
                          className="text-xs text-slate-500 italic"
                          title="Sätt ditt eget betyg på ölen för att se snittet"
                        >
                          Dold
                        </span>
                      ) : (
                        <span className="text-xs text-slate-600">–</span>
                      )}
                    </td>

                    {/* Individual scores for all testers */}
                    {TESTERS.map((tester) => {
                      const score = dayRating[tester.id]?.score;
                      const hasScore = typeof score === 'number';
                      const testerStyle = hasScore && userHasRated ? getScoreStyle(score) : null;
                      const isActiveColumn = sortKey === tester.id;
                      return (
                        <td
                          key={tester.id}
                          className={`py-4 px-2 text-center font-mono tabular-nums transition-colors ${
                            isActiveColumn ? 'bg-amber-500/[0.05]' : ''
                          }`}
                        >
                          {hasScore ? (
                            userHasRated ? (
                              <span
                                className={isActiveColumn ? 'text-sm font-extrabold' : 'text-xs font-bold'}
                                style={{ color: testerStyle?.color }}
                              >
                                {score.toFixed(1)}
                              </span>
                            ) : (
                              <span
                                className="text-slate-500 text-xs"
                                title="Sätt ditt eget betyg på ölen för att se andras betyg"
                              >
                                •
                              </span>
                            )
                          ) : (
                            <span className="text-slate-600 text-xs">–</span>
                          )}
                        </td>
                      );
                    })}

                    {/* Completion count & chevron */}
                    <td className="py-4 pr-4 pl-2 text-right">
                      <div className="inline-flex items-center gap-2 text-xs text-slate-400">
                        <span className="font-mono tabular-nums">
                          {stats.count}/{stats.totalTesters}
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-amber-400 transition-colors" />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
