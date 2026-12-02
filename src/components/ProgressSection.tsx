import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  BarChart2,
  BookOpen,
  Check,
  X,
  Pencil,
  Headphones,
} from 'lucide-react';
import {
  CardSrsState,
  ConfidenceRating,
  Deck,
  Flashcard,
  RatingKey,
  StudyStats,
  UiLanguage,
} from '../types';
import {
  CuteFlameIcon,
  CuteLayersIcon,
  CuteChartIcon,
} from './KawaiiIllustrations';
import { AnimatedMascotScene } from './AnimatedMascotScene';
import { ScaleProgressBar } from './MotionPrimitives';
import { getUiStrings } from '../data/uiStrings';
import { cardSupportsMode } from '../utils/confidenceLoopEngine';
import { getCardProgressSummary } from '../utils/srsEngine';

interface ProgressSectionProps {
  decks: Deck[];
  cards: Flashcard[];
  stats: StudyStats;
  srsMap: Record<string, CardSrsState>;
  uiLanguage?: UiLanguage;
}

const RATING_BAR_STYLES: Record<
  RatingKey,
  { badge: string; bar: string; track: string }
> = {
  '1': {
    badge: 'bg-[#FAD7DC]/75 border-[#E598A4] text-[#7F3643]',
    bar: 'bg-[#E58F9D]',
    track: 'bg-[#FAD7DC]/45',
  },
  '2': {
    badge: 'bg-[#FBE7D3]/85 border-[#E5BE96] text-[#7D4E23]',
    bar: 'bg-[#E4AC75]',
    track: 'bg-[#FBE7D3]/60',
  },
  '3': {
    badge: 'bg-[#F3E9DC] border-[#D8C5B4] text-[#6B5344]',
    bar: 'bg-[#C8AC93]',
    track: 'bg-[#F3E9DC]/75',
  },
  '4': {
    badge: 'bg-[#E5EFD9] border-[#B4C89D] text-[#3F5530]',
    bar: 'bg-[#9BB087]',
    track: 'bg-[#E5EFD9]/75',
  },
  '5': {
    badge: 'bg-[#DCE8CE] border-[#96B07E] text-[#2F4522]',
    bar: 'bg-[#7A9665]',
    track: 'bg-[#DCE8CE]/75',
  },
};

function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const ProgressSection: React.FC<ProgressSectionProps> = ({
  decks,
  cards,
  stats,
  srsMap,
  uiLanguage = 'en',
}) => {
  const t = getUiStrings(uiLanguage).progress;
  const totalCards = cards.length;

  // Skip-delay tooltip group state for the 4-week heatmap (300ms first hover -> 0ms neighbor switch)
  const [activeCellKey, setActiveCellKey] = useState<string | null>(null);
  const [tooltipInstant, setTooltipInstant] = useState(false);
  const openDelayRef = useRef<number | null>(null);
  const closeGraceRef = useRef<number | null>(null);
  const groupWarmRef = useRef(false);

  const clearTooltipTimers = () => {
    if (openDelayRef.current !== null) {
      window.clearTimeout(openDelayRef.current);
      openDelayRef.current = null;
    }
    if (closeGraceRef.current !== null) {
      window.clearTimeout(closeGraceRef.current);
      closeGraceRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTooltipTimers();
  }, []);

  const handleCellEnter = (cellKey: string) => {
    clearTooltipTimers();
    if (groupWarmRef.current) {
      setTooltipInstant(true);
      setActiveCellKey(cellKey);
      return;
    }
    openDelayRef.current = window.setTimeout(() => {
      openDelayRef.current = null;
      groupWarmRef.current = true;
      setTooltipInstant(false);
      setActiveCellKey(cellKey);
    }, 300);
  };

  const handleCellLeave = () => {
    clearTooltipTimers();
    closeGraceRef.current = window.setTimeout(() => {
      closeGraceRef.current = null;
      groupWarmRef.current = false;
      setActiveCellKey(null);
    }, 140);
  };

  const handleCellTap = (cellKey: string) => {
    clearTooltipTimers();
    if (activeCellKey === cellKey) {
      groupWarmRef.current = false;
      setActiveCellKey(null);
    } else {
      groupWarmRef.current = true;
      setTooltipInstant(false);
      setActiveCellKey(cellKey);
    }
  };

  const { summaryById, practicedCount, confidentCount, tierCounts } = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getCardProgressSummary>>();
    let practiced = 0;
    let confident = 0;
    const tiers: Record<ConfidenceRating, number> = {
      0: 0,
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    };

    for (const card of cards) {
      const summary = getCardProgressSummary(srsMap, card);
      map.set(card.id, summary);
      if (summary.practiced) practiced += 1;
      if (summary.confident) confident += 1;
      tiers[summary.confidenceBucket] += 1;
    }

    return {
      summaryById: map,
      practicedCount: practiced,
      confidentCount: confident,
      tierCounts: tiers,
    };
  }, [cards, srsMap]);

  const vocabCards = useMemo(
    () => cards.filter((c) => cardSupportsMode(c, 'vocab')),
    [cards]
  );
  const writingCards = useMemo(
    () => cards.filter((c) => cardSupportsMode(c, 'writing')),
    [cards]
  );
  const listeningCards = useMemo(
    () => cards.filter((c) => cardSupportsMode(c, 'listening')),
    [cards]
  );

  const ratingCountsSum = (['1', '2', '3', '4', '5'] as RatingKey[]).reduce(
    (sum, k) => sum + (stats.ratingCounts?.[k] ?? 0),
    0
  );
  const totalRatingsLogged = Math.max(stats.totalReviews ?? 0, ratingCountsSum);

  const displayAccuracy =
    totalRatingsLogged > 0 || stats.todayLearned > 0 ? stats.weeklyAccuracy : 0;

  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (displayAccuracy / 100) * circumference;

  const heatmapCells = useMemo(() => {
    const now = new Date();
    const todayKey = formatLocalDateKey(now);
    const dayMon0 = (now.getDay() + 6) % 7;
    const currentWeekSunday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + (6 - dayMon0)
    );
    const startMonday = new Date(
      currentWeekSunday.getFullYear(),
      currentWeekSunday.getMonth(),
      currentWeekSunday.getDate() - 27
    );
    const locale = uiLanguage === 'de' ? 'de-DE' : 'en-US';

    return stats.activityGrid.map((week, wIdx) =>
      week.map((val, dIdx) => {
        const cellDate = new Date(
          startMonday.getFullYear(),
          startMonday.getMonth(),
          startMonday.getDate() + wIdx * 7 + dIdx
        );
        const dateKey = formatLocalDateKey(cellDate);
        const count = stats.dailyHistory?.[dateKey]?.reviewed ?? 0;
        const formattedDate = cellDate.toLocaleDateString(locale, {
          month: 'short',
          day: 'numeric',
        });
        return {
          key: `${wIdx}-${dIdx}`,
          intensity: val,
          dateKey,
          formattedDate,
          count,
          isToday: dateKey === todayKey,
        };
      })
    );
  }, [stats.activityGrid, stats.dailyHistory, uiLanguage]);

  const getCellColor = (intensity: number) => {
    switch (intensity) {
      case 3:
        return 'bg-[#9BAE88] border-[#8B9E78]';
      case 2:
        return 'bg-[#BCCAA9] border-[#ACBA99]';
      case 1:
        return 'bg-[#DCE5D0] border-[#CCD5C0]';
      default:
        return 'bg-[#F8F1E7] border-[#E9D8C8]';
    }
  };

  const toPercent = (count: number, total: number) => {
    if (total <= 0 || count <= 0) return 0;
    return Math.round((count / total) * 100);
  };

  const vocabPracticed = vocabCards.filter((c) => summaryById.get(c.id)?.practiced).length;
  const writingPracticed = writingCards.filter((c) => summaryById.get(c.id)?.practiced).length;
  const listeningPracticed = listeningCards.filter(
    (c) => summaryById.get(c.id)?.practiced
  ).length;

  return (
    <div className="w-full max-w-4xl mx-auto">
      <div className="bg-[#FFF9F3] border border-[#E9D8C8] rounded-3xl p-4 sm:p-6 shadow-2xs space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#E8EEDD] border border-[#A9B99A] flex items-center justify-center shrink-0">
            <BarChart2 className="w-5 h-5 text-[#49352D]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#49352D] leading-tight">
              {t.title}
            </h1>
            <p className="text-xs font-semibold text-[#8C7568] mt-0.5 leading-snug">
              {t.subtitle}
            </p>
          </div>
        </div>

        {/* 1. Three Compact Statistics */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5 items-stretch">
          <div className="bg-[#FFFDF9] border border-[#E9D8C8] rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-center text-center sm:text-left gap-2 sm:gap-3 min-w-0">
            <CuteFlameIcon className="w-10 h-10 shrink-0" />
            <div className="min-w-0">
              <p className="text-base sm:text-xl font-bold text-[#49352D] tabular-nums leading-tight whitespace-nowrap">
                {stats.streakDays}{' '}
                {stats.streakDays === 1 ? t.daySingular : t.dayPlural}
              </p>
              <p className="text-[11px] sm:text-xs font-semibold text-[#8C7568] leading-snug mt-0.5">
                {t.streakLabel}
              </p>
            </div>
          </div>

          <div className="bg-[#FFFDF9] border border-[#E9D8C8] rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-center text-center sm:text-left gap-2 sm:gap-3 min-w-0">
            <CuteLayersIcon className="w-10 h-10 shrink-0" />
            <div className="min-w-0">
              <p className="text-base sm:text-xl font-bold text-[#49352D] tabular-nums leading-tight whitespace-nowrap">
                {practicedCount} / {totalCards}
              </p>
              <p className="text-[11px] sm:text-xs font-semibold text-[#8C7568] leading-snug mt-0.5">
                {t.cardsPracticed}
              </p>
              <p className="text-[10px] font-bold text-[#5D734C] tabular-nums leading-tight mt-0.5">
                {t.confidentSub(confidentCount)}
              </p>
            </div>
          </div>

          <div className="bg-[#FFFDF9] border border-[#E9D8C8] rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-center text-center sm:text-left gap-2 sm:gap-3 min-w-0">
            <CuteChartIcon className="w-10 h-10 shrink-0" />
            <div className="min-w-0">
              <p className="text-base sm:text-xl font-bold text-[#49352D] tabular-nums leading-tight whitespace-nowrap">
                {displayAccuracy}%
              </p>
              <p className="text-[11px] sm:text-xs font-semibold text-[#8C7568] leading-snug mt-0.5">
                {t.accuracy}
              </p>
            </div>
          </div>
        </div>

        {/* 2. Weekly Activity Grid + Accuracy Ring + Today's Summary */}
        <div className="bg-[#FFFDF9] border border-[#E9D8C8] rounded-2xl p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-5 flex flex-col items-center lg:items-start">
            <p className="text-xs font-bold text-[#6B5344] mb-2.5">
              {t.weeklyActivity}
            </p>
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center">
              {t.weekdays.map((day) => (
                <span key={day} className="text-[11px] font-bold text-[#8C7568]">
                  {day}
                </span>
              ))}

              {heatmapCells.map((week) =>
                week.map((cell) => {
                  const isOpen = activeCellKey === cell.key;
                  return (
                    <div key={cell.key} className="relative flex items-center justify-center">
                      <button
                        type="button"
                        onMouseEnter={() => handleCellEnter(cell.key)}
                        onMouseLeave={handleCellLeave}
                        onClick={() => handleCellTap(cell.key)}
                        onFocus={() => {
                          clearTooltipTimers();
                          groupWarmRef.current = true;
                          setTooltipInstant(false);
                          setActiveCellKey(cell.key);
                        }}
                        onBlur={() => {
                          if (activeCellKey === cell.key) {
                            groupWarmRef.current = false;
                            setActiveCellKey(null);
                          }
                        }}
                        aria-label={`${cell.formattedDate}: ${t.reviewsWord(cell.count)}`}
                        className={`pressable-sm w-7 h-7 sm:w-7.5 sm:h-7.5 rounded-lg border cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E98F9C] ${getCellColor(
                          cell.intensity
                        )} ${
                          cell.isToday
                            ? 'ring-2 ring-[#E98F9C]/80 ring-offset-1 ring-offset-[#FFFDF9]'
                            : ''
                        }`}
                      />
                      <span
                        role="tooltip"
                        aria-hidden={!isOpen}
                        data-state={isOpen ? 'open' : 'closed'}
                        data-instant={tooltipInstant ? 'true' : undefined}
                        className="tooltip-surface pointer-events-none absolute bottom-full left-1/2 mb-1.5 z-30 whitespace-nowrap px-2.5 py-1 rounded-xl bg-[#49352D] text-[#FFFDF9] text-[11px] font-bold shadow-md tabular-nums"
                      >
                        {cell.formattedDate} · {t.reviewsWord(cell.count)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-2.5 flex items-center gap-1.5 text-[10px] font-bold text-[#8C7568]">
              <span>{t.lessLabel}</span>
              {[0, 1, 2, 3].map((lvl) => (
                <span
                  key={lvl}
                  className={`w-3 h-3 rounded-xs border ${getCellColor(lvl)}`}
                />
              ))}
              <span>{t.moreLabel}</span>
            </div>
          </div>

          <div className="lg:col-span-3 flex flex-col items-center justify-center pt-4 border-t border-[#E9D8C8] lg:pt-0 lg:border-t-0">
            <div className="relative w-26 h-26 sm:w-28 sm:h-28 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke="#F4B5BE"
                  strokeOpacity="0.45"
                  strokeWidth="12"
                />
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke="#A9B99A"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-[stroke-dashoffset] duration-300 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xl font-bold text-[#49352D] tabular-nums">
                  {displayAccuracy}%
                </span>
                <span className="text-[11px] font-bold text-[#6B5344]">
                  {t.correctWord}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 divide-y divide-[#E9D8C8] pt-3 border-t border-[#E9D8C8] lg:pt-0 lg:border-t-0">
            <div className="py-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-4 h-4 text-[#8C7568] shrink-0" />
                <span className="text-sm font-bold text-[#49352D]">
                  {t.learnedToday}
                </span>
              </div>
              <span className="text-base font-bold text-[#49352D] tabular-nums shrink-0">
                {stats.todayLearned}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Check className="w-4 h-4 text-[#5D734C] stroke-[2.8] shrink-0" />
                <span className="text-sm font-bold text-[#49352D]">
                  {t.correctWord}
                </span>
              </div>
              <span className="text-base font-bold text-[#49352D] tabular-nums shrink-0">
                {stats.todayCorrect}
              </span>
            </div>

            <div className="py-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <X className="w-4 h-4 text-[#C86D7A] stroke-[2.8] shrink-0" />
                <span className="text-sm font-bold text-[#49352D]">
                  {t.wrongToday}
                </span>
              </div>
              <span className="text-base font-bold text-[#49352D] tabular-nums shrink-0">
                {stats.todayWrong}
              </span>
            </div>
          </div>
        </div>

        {/* 3. Confidence Ratings Breakdown */}
        <div className="bg-[#FFFDF9] border border-[#E9D8C8] rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <h2 className="text-sm font-bold text-[#49352D]">
              {t.confidenceBreakdownTitle}
            </h2>
            <span className="px-2.5 py-1 rounded-full bg-[#FDF7F0] border border-[#E9D8C8] text-[11px] font-bold text-[#6B5344] tabular-nums">
              {t.totalRatingsLogged(totalRatingsLogged)}
            </span>
          </div>

          <div className="space-y-2.5">
            {t.ratingTiers.map((tier) => {
              const tierNum = Number(tier.key) as ConfidenceRating;
              const cardCount = tierCounts[tierNum] ?? 0;
              const tapCount = stats.ratingCounts?.[tier.key] ?? 0;
              const style = RATING_BAR_STYLES[tier.key];
              const fillPct = toPercent(cardCount, Math.max(practicedCount, 1));

              return (
                <div
                  key={tier.key}
                  className="flex items-center gap-2.5 sm:gap-3"
                >
                  <span
                    className={`w-[88px] sm:w-[96px] shrink-0 text-center px-2 py-1 rounded-xl border text-[11px] font-bold whitespace-nowrap ${style.badge}`}
                  >
                    {tier.label}
                  </span>

                  <div className="flex-1 min-w-0">
                    <ScaleProgressBar
                      percent={fillPct}
                      minNonZeroPct={6}
                      trackClassName={style.track}
                      fillClassName={style.bar}
                      heightClassName="h-2.5"
                    />
                  </div>

                  <div className="shrink-0 text-right tabular-nums min-w-[92px] sm:min-w-[116px]">
                    <span className="text-xs font-bold text-[#49352D]">
                      {t.tierCardsCount(cardCount)}
                    </span>
                    <span className="block sm:inline sm:ml-1.5 text-[10px] font-semibold text-[#8C7568]">
                      ({t.tierTapsLogged(tapCount)})
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3.5 pt-3 border-t border-[#EFE4D8] flex items-center justify-between gap-2 text-xs font-bold text-[#8C7568]">
            <span>{t.newUnseenLabel}</span>
            <span className="tabular-nums text-[#6B5344]">
              {tierCounts[0]} / {totalCards}
            </span>
          </div>
        </div>

        {/* 4. Progress by Learning Mode & Deck */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#FFFDF9] border border-[#E9D8C8] rounded-2xl p-4 sm:p-5">
            <h2 className="text-sm font-bold text-[#49352D] mb-3">{t.byMode}</h2>

            <div className="space-y-2.5">
              <div className="p-3 rounded-2xl bg-[#F4B5BE]/25 border border-[#E98F9C]/40">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#49352D] mb-1.5">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <BookOpen className="w-4 h-4 text-[#C86D7A] shrink-0" />
                    <span className="truncate">{t.vocab}</span>
                  </span>
                  <span className="tabular-nums shrink-0">
                    {vocabPracticed} / {vocabCards.length}
                  </span>
                </div>
                <ScaleProgressBar
                  percent={toPercent(vocabPracticed, vocabCards.length)}
                  minNonZeroPct={6}
                  trackClassName="bg-[#F4B5BE]/40"
                  fillClassName="bg-[#E98F9C]"
                  heightClassName="h-2"
                />
              </div>

              <div className="p-3 rounded-2xl bg-[#E8EEDD]/80 border border-[#A9B99A]/50">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#49352D] mb-1.5">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Pencil className="w-4 h-4 text-[#5D734C] shrink-0" />
                    <span className="truncate">{t.writing}</span>
                  </span>
                  <span className="tabular-nums shrink-0">
                    {writingPracticed} / {writingCards.length}
                  </span>
                </div>
                <ScaleProgressBar
                  percent={toPercent(writingPracticed, writingCards.length)}
                  minNonZeroPct={6}
                  trackClassName="bg-[#D1DEC0]"
                  fillClassName="bg-[#A9B99A]"
                  heightClassName="h-2"
                />
              </div>

              <div className="p-3 rounded-2xl bg-[#E8D9EB]/65 border border-[#C9B3CE]">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#49352D] mb-1.5">
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <Headphones className="w-4 h-4 text-[#7D5987] shrink-0" />
                    <span className="truncate">{t.listening}</span>
                  </span>
                  <span className="tabular-nums shrink-0">
                    {listeningPracticed} / {listeningCards.length}
                  </span>
                </div>
                <ScaleProgressBar
                  percent={toPercent(listeningPracticed, listeningCards.length)}
                  minNonZeroPct={6}
                  trackClassName="bg-[#D6C2DB]"
                  fillClassName="bg-[#B48EB9]"
                  heightClassName="h-2"
                />
              </div>
            </div>
          </div>

          <div className="bg-[#FFFDF9] border border-[#E9D8C8] rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#49352D] mb-3">{t.byDeck}</h2>
              <div className="space-y-2.5">
                {decks.map((deck) => {
                  const dCards = cards.filter((c) => c.deckId === deck.id);
                  const dPracticed = dCards.filter(
                    (c) => summaryById.get(c.id)?.practiced
                  ).length;
                  const pct = dCards.length
                    ? Math.round((dPracticed / dCards.length) * 100)
                    : 0;
                  return (
                    <div key={deck.id}>
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#6B5344] mb-1">
                        <span className="truncate">{deck.title}</span>
                        <span className="tabular-nums shrink-0">
                          {dPracticed} / {dCards.length} ({pct}%)
                        </span>
                      </div>
                      <ScaleProgressBar
                        percent={pct}
                        minNonZeroPct={6}
                        trackClassName="bg-[#F8F1E7]"
                        fillClassName={
                          deck.theme === 'pink'
                            ? 'bg-[#E98F9C]'
                            : deck.theme === 'lavender'
                            ? 'bg-[#B48EB9]'
                            : 'bg-[#A9B99A]'
                        }
                        heightClassName="h-1.5"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-[#E9D8C8] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-chinese text-sm font-bold text-[#49352D]">
                  加油！一天一点点 ♡
                </p>
                <p className="text-xs font-semibold text-[#8C7568] leading-snug">
                  {t.practicedSummary(practicedCount, confidentCount, totalCards)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <AnimatedMascotScene
                  mascot="gardenerKeroppi"
                  className="w-15 h-15"
                  accents={['leafGreen', 'sparkleFour']}
                  idleMotion="breathe"
                />
                <AnimatedMascotScene
                  mascot="lanternFestival"
                  className="w-15 h-15"
                  accents={['starGold']}
                  idleMotion="float"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

