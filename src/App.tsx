/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  AppSection,
  CardSrsState,
  DailyStudyRecord,
  Deck,
  DeckIllustrationType,
  DeckTheme,
  Flashcard,
  PlacementResult,
  RatingKey,
  ReviewRating,
  SessionModeFilter,
  StudyDirection,
  StudyMode,
  StudyStats,
  UiLanguage,
  UserSettings,
} from './types';
import {
  INITIAL_CARDS,
  INITIAL_DECKS,
  INITIAL_PLACEMENT,
  INITIAL_SETTINGS,
  INITIAL_STATS,
  PLACEMENT_QUESTIONS,
} from './data/initialData';
import { DesktopSidebar, MobileBottomNav } from './components/Navigation';
import { HomeDashboard } from './components/HomeDashboard';
import { StudySection } from './components/StudySection';
import { DecksSection } from './components/DecksSection';
import { ProgressSection } from './components/ProgressSection';
import { SettingsSection } from './components/SettingsSection';
import { PlacementQuizModal } from './components/PlacementQuizModal';
import {
  applyPlacementCalibration,
  computeNextSrsState,
  getCardSrsForDirection,
} from './utils/srsEngine';
import {
  getSrsStateKey,
  normalizeRatingKey,
  normalizeStudyDirection,
} from './utils/confidenceLoopEngine';

const STORAGE_KEYS = {
  DECKS: 'zwkp_decks_v2',
  CARDS: 'zwkp_cards_v2',
  SETTINGS: 'zwkp_settings_v1',
  STATS: 'zwkp_stats_v2',
  SRS: 'zwkp_srs_v2',
  PLACEMENT: 'zwkp_placement_v1',
  EN_PHILOSOPHY_MIGRATED: 'zwkp_en_philosophy_v1',
};

function loadFromStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function loadMergedDecks(): Deck[] {
  const saved = loadFromStorage<Deck[]>(STORAGE_KEYS.DECKS, INITIAL_DECKS);
  const builtInIds = new Set(INITIAL_DECKS.map((d) => d.id));
  const customDecks = saved.filter((d) => !builtInIds.has(d.id));
  return [...INITIAL_DECKS, ...customDecks];
}

function loadMergedCards(): Flashcard[] {
  const saved = loadFromStorage<Flashcard[]>(STORAGE_KEYS.CARDS, INITIAL_CARDS);
  const savedById = new Map(saved.map((c) => [c.id, c]));
  const builtInIds = new Set(INITIAL_CARDS.map((c) => c.id));

  // Refresh built-in cards (English primary meanings, corrected pinyin/notes) while keeping progress
  const mergedBuiltIns = INITIAL_CARDS.map((fresh) => {
    const prev = savedById.get(fresh.id);
    if (!prev) return fresh;
    return {
      ...fresh,
      learned: prev.learned ?? fresh.learned,
      lastRating: prev.lastRating ?? fresh.lastRating,
    };
  });

  const customCards = saved.filter((c) => !builtInIds.has(c.id));
  return [...mergedBuiltIns, ...customCards];
}

function loadMigratedSettings(): UserSettings {
  const raw = loadFromStorage<UserSettings>(STORAGE_KEYS.SETTINGS, INITIAL_SETTINGS);
  const migratedDir = normalizeStudyDirection(raw.defaultDirection);
  let uiLanguage: UiLanguage = raw.uiLanguage ?? INITIAL_SETTINGS.uiLanguage ?? 'en';

  if (typeof window !== 'undefined') {
    try {
      if (!window.localStorage.getItem(STORAGE_KEYS.EN_PHILOSOPHY_MIGRATED)) {
        uiLanguage = 'en';
        window.localStorage.setItem(STORAGE_KEYS.EN_PHILOSOPHY_MIGRATED, '1');
      }
    } catch {
      // ignore storage errors
    }
  }

  return {
    ...INITIAL_SETTINGS,
    ...raw,
    uiLanguage,
    defaultDirection: migratedDir,
  };
}

const RATING_KEYS: RatingKey[] = ['1', '2', '3', '4', '5'];

function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addLocalDays(date: Date, deltaDays: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + deltaDays);
}

function diffCalendarDays(earlierKey: string, laterKey: string): number {
  const [ey, em, ed] = earlierKey.split('-').map(Number);
  const [ly, lm, ld] = laterKey.split('-').map(Number);
  if (!ey || !em || !ed || !ly || !lm || !ld) return 0;
  const earlierUtc = Date.UTC(ey, em - 1, ed);
  const laterUtc = Date.UTC(ly, lm - 1, ld);
  return Math.round((laterUtc - earlierUtc) / 86400_000);
}

function reviewsToIntensity(reviewed: number): number {
  if (reviewed <= 0) return 0;
  if (reviewed <= 9) return 1;
  if (reviewed <= 24) return 2;
  return 3;
}

function buildActivityGrid(
  dailyHistory: Record<string, DailyStudyRecord>,
  now: Date = new Date()
): number[][] {
  const dayMon0 = (now.getDay() + 6) % 7;
  const currentWeekSunday = addLocalDays(now, 6 - dayMon0);
  const startMonday = addLocalDays(currentWeekSunday, -27);

  const grid: number[][] = [];
  for (let week = 0; week < 4; week++) {
    const row: number[] = [];
    for (let day = 0; day < 7; day++) {
      const cellDate = addLocalDays(startMonday, week * 7 + day);
      const key = getLocalDateKey(cellDate);
      row.push(reviewsToIntensity(dailyHistory[key]?.reviewed ?? 0));
    }
    grid.push(row);
  }
  return grid;
}

function computeWeeklyAccuracy(
  dailyHistory: Record<string, DailyStudyRecord>,
  todayCorrect: number,
  todayLearned: number,
  now: Date = new Date()
): number {
  let reviewed7d = 0;
  let correct7d = 0;
  for (let i = 0; i < 7; i++) {
    const key = getLocalDateKey(addLocalDays(now, -i));
    const rec = dailyHistory[key];
    if (rec) {
      reviewed7d += rec.reviewed || 0;
      correct7d += rec.correct || 0;
    }
  }
  if (reviewed7d > 0) {
    return Math.round((correct7d / reviewed7d) * 100);
  }
  if (todayLearned > 0) {
    return Math.round((todayCorrect / todayLearned) * 100);
  }
  return 0;
}

function normalizeRatingCounts(
  raw?: Partial<Record<RatingKey, number>>
): Record<RatingKey, number> {
  const normalized = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } as Record<RatingKey, number>;
  if (!raw) return normalized;
  for (const key of RATING_KEYS) {
    const value = raw[key];
    normalized[key] = typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  }
  return normalized;
}

function countDueSrsCards(
  srsMap: Record<string, CardSrsState>,
  now: Date = new Date()
): number {
  const nowMs = now.getTime();
  const dueCardIds = new Set<string>();
  for (const [key, state] of Object.entries(srsMap)) {
    if (!state || state.reviewCount <= 0 || state.mastered) continue;
    const dueMs = new Date(state.dueAt).getTime();
    if (!Number.isNaN(dueMs) && dueMs <= nowMs) {
      dueCardIds.add(key.split('::')[0]);
    }
  }
  return dueCardIds.size;
}

function syncStatsForToday(
  raw: StudyStats,
  now: Date = new Date(),
  srsDueCount = 0
): StudyStats {
  const todayKey = getLocalDateKey(now);
  const dailyHistory: Record<string, DailyStudyRecord> = {
    ...(raw.dailyHistory ?? {}),
  };
  const ratingCounts = normalizeRatingCounts(raw.ratingCounts);
  const historyTotal = Object.values(dailyHistory).reduce(
    (sum, rec) => sum + (rec?.reviewed || 0),
    0
  );
  const ratingTotal = RATING_KEYS.reduce((sum, key) => sum + ratingCounts[key], 0);
  let totalReviews = Math.max(
    typeof raw.totalReviews === 'number' && Number.isFinite(raw.totalReviews)
      ? raw.totalReviews
      : 0,
    historyTotal,
    ratingTotal
  );

  let effectiveLastDate = raw.lastStudyDate;
  let streakDays = raw.streakDays || 0;
  let todayLearned = raw.todayLearned || 0;
  let todayCorrect = raw.todayCorrect || 0;
  let todayWrong = raw.todayWrong || 0;
  let dueToday =
    typeof raw.dueToday === 'number' && Number.isFinite(raw.dueToday)
      ? raw.dueToday
      : Math.max(25, srsDueCount);

  // Backward compatibility: preserve an in-progress session stored before lastStudyDate existed
  if (!effectiveLastDate && Object.keys(dailyHistory).length === 0 && todayLearned > 0) {
    dailyHistory[todayKey] = {
      reviewed: todayLearned,
      correct: todayCorrect,
      wrong: todayWrong,
    };
    effectiveLastDate = todayKey;
    streakDays = Math.max(1, streakDays);
    totalReviews = Math.max(totalReviews, todayLearned);
  }

  if (effectiveLastDate && effectiveLastDate !== todayKey) {
    todayLearned = 0;
    todayCorrect = 0;
    todayWrong = 0;
    dueToday = Math.max(25, srsDueCount);

    const dayGap = diffCalendarDays(effectiveLastDate, todayKey);
    if (dayGap > 1 || dayGap < 0) {
      streakDays = 0;
    }
  } else if (!effectiveLastDate) {
    todayLearned = 0;
    todayCorrect = 0;
    todayWrong = 0;
    streakDays = 0;
    dueToday = Math.max(25, srsDueCount, dueToday);
  } else if (effectiveLastDate === todayKey && todayLearned > 0 && !dailyHistory[todayKey]) {
    dailyHistory[todayKey] = {
      reviewed: todayLearned,
      correct: todayCorrect,
      wrong: todayWrong,
    };
  }

  const activityGrid = buildActivityGrid(dailyHistory, now);
  const weeklyAccuracy = computeWeeklyAccuracy(
    dailyHistory,
    todayCorrect,
    todayLearned,
    now
  );

  return {
    ...INITIAL_STATS,
    ...raw,
    streakDays,
    weeklyAccuracy,
    todayLearned,
    todayCorrect,
    todayWrong,
    dueToday,
    activityGrid,
    lastStudyDate: effectiveLastDate,
    totalReviews,
    dailyHistory,
    ratingCounts,
  };
}

function loadMergedStats(srsMap: Record<string, CardSrsState>): StudyStats {
  const saved = loadFromStorage<StudyStats>(STORAGE_KEYS.STATS, INITIAL_STATS);
  const dueCount = countDueSrsCards(srsMap);
  return syncStatsForToday(saved, new Date(), dueCount);
}

export default function App() {
  const [activeSection, setActiveSection] = useState<AppSection>('home');
  const [navTransition, setNavTransition] = useState<'fade' | 'push' | 'pop'>('fade');
  const [decks, setDecks] = useState<Deck[]>(() => loadMergedDecks());
  const [cards, setCards] = useState<Flashcard[]>(() => loadMergedCards());
  const [settings, setSettings] = useState<UserSettings>(() => loadMigratedSettings());
  const [srsMap, setSrsMap] = useState<Record<string, CardSrsState>>(() =>
    loadFromStorage(STORAGE_KEYS.SRS, {})
  );
  const [stats, setStats] = useState<StudyStats>(() => loadMergedStats(srsMap));
  const [placement, setPlacement] = useState<PlacementResult>(() =>
    loadFromStorage(STORAGE_KEYS.PLACEMENT, INITIAL_PLACEMENT)
  );

  const [selectedDeckId, setSelectedDeckId] = useState<string>('cantonese-bridge');
  const [activeDeckDetailId, setActiveDeckDetailId] = useState<string | null>(null);
  const [studyInitialMode, setStudyInitialMode] = useState<SessionModeFilter>('all');
  const [studyReturnToDetail, setStudyReturnToDetail] = useState(false);
  const [showPlacementModal, setShowPlacementModal] = useState(false);
  const [decksModalOpen, setDecksModalOpen] = useState(false);
  const [studyMenuOpen, setStudyMenuOpen] = useState(false);

  const closeDecksModalRef = useRef<(() => boolean) | null>(null);
  const closeStudyMenuRef = useRef<(() => boolean) | null>(null);
  const syncedHistoryDepthRef = useRef(0);
  const pendingSilentPopsRef = useRef(0);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.DECKS, JSON.stringify(decks));
    } catch {
      // ignore storage errors
    }
  }, [decks]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.CARDS, JSON.stringify(cards));
    } catch {
      // ignore storage errors
    }
  }, [cards]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.STATS, JSON.stringify(stats));
    } catch {
      // ignore storage errors
    }
  }, [stats]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.SRS, JSON.stringify(srsMap));
    } catch {
      // ignore storage errors
    }
  }, [srsMap]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.PLACEMENT, JSON.stringify(placement));
    } catch {
      // ignore storage errors
    }
  }, [placement]);

  const handleStartStudy = useCallback(
    (deckId?: string, initialMode: SessionModeFilter = 'all', fromDeckDetail = false) => {
      if (deckId) {
        setSelectedDeckId(deckId);
      }
      setStudyInitialMode(initialMode);
      setStudyReturnToDetail(fromDeckDetail);
      setNavTransition('push');
      setActiveSection('study');
      window.scrollTo(0, 0);
    },
    []
  );

  const handleOpenDeckDetail = useCallback((deckId: string) => {
    setActiveDeckDetailId(deckId);
    setNavTransition('push');
    setActiveSection('decks');
    window.scrollTo(0, 0);
  }, []);

  const handleNavigate = useCallback(
    (section: AppSection, transition: 'fade' | 'push' | 'pop' = 'fade') => {
      if (section === 'decks') {
        setActiveDeckDetailId(null);
      }
      if (section !== 'study') {
        setStudyMenuOpen(false);
      }
      if (section !== 'decks') {
        setDecksModalOpen(false);
        if (section !== 'study') {
          setActiveDeckDetailId(null);
        }
      }
      if (section === 'study') {
        setStudyReturnToDetail(false);
      }
      setNavTransition(transition);
      setActiveSection(section);
      window.scrollTo(0, 0);
    },
    []
  );

  const handleBackFromStudy = useCallback(() => {
    setStudyMenuOpen(false);
    setNavTransition('pop');
    if (studyReturnToDetail && selectedDeckId) {
      setActiveDeckDetailId(selectedDeckId);
      setActiveSection('decks');
    } else {
      setActiveDeckDetailId(null);
      setActiveSection('home');
    }
    window.scrollTo(0, 0);
  }, [studyReturnToDetail, selectedDeckId]);

  const desiredHistoryDepth =
    (activeSection !== 'home' ? 1 : 0) +
    (activeDeckDetailId !== null &&
    (activeSection === 'decks' ||
      (activeSection === 'study' && studyReturnToDetail))
      ? 1
      : 0) +
    (activeSection === 'study' && studyReturnToDetail ? 1 : 0) +
    (showPlacementModal ? 1 : 0) +
    (decksModalOpen ? 1 : 0) +
    (studyMenuOpen ? 1 : 0);

  const backStackStateRef = useRef({
    activeSection,
    activeDeckDetailId,
    showPlacementModal,
  });
  backStackStateRef.current = {
    activeSection,
    activeDeckDetailId,
    showPlacementModal,
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.history.replaceState({ lkDepth: 0 }, '');
    syncedHistoryDepthRef.current = 0;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (desiredHistoryDepth > syncedHistoryDepthRef.current) {
      while (syncedHistoryDepthRef.current < desiredHistoryDepth) {
        syncedHistoryDepthRef.current += 1;
        window.history.pushState(
          { lkDepth: syncedHistoryDepthRef.current },
          ''
        );
      }
    } else if (desiredHistoryDepth < syncedHistoryDepthRef.current) {
      const diff = desiredHistoryDepth - syncedHistoryDepthRef.current;
      syncedHistoryDepthRef.current = desiredHistoryDepth;
      pendingSilentPopsRef.current += 1;
      window.history.go(diff);
    }
  }, [desiredHistoryDepth]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = (e: PopStateEvent) => {
      const browserDepth =
        e.state && typeof e.state.lkDepth === 'number'
          ? e.state.lkDepth
          : 0;

      if (pendingSilentPopsRef.current > 0) {
        pendingSilentPopsRef.current -= 1;
        syncedHistoryDepthRef.current = browserDepth;
        return;
      }

      const prevSynced = syncedHistoryDepthRef.current;
      syncedHistoryDepthRef.current = browserDepth;
      if (browserDepth >= prevSynced) return;

      const s = backStackStateRef.current;
      if (s.showPlacementModal) {
        setShowPlacementModal(false);
        return;
      }
      if (s.activeSection === 'decks' && closeDecksModalRef.current?.()) {
        return;
      }
      if (s.activeSection === 'study' && closeStudyMenuRef.current?.()) {
        return;
      }
      if (s.activeSection === 'study') {
        handleBackFromStudy();
        return;
      }
      if (s.activeSection === 'decks' && s.activeDeckDetailId !== null) {
        setNavTransition('pop');
        setActiveDeckDetailId(null);
        window.scrollTo(0, 0);
        return;
      }
      if (s.activeSection !== 'home') {
        handleNavigate('home', 'pop');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [handleBackFromStudy, handleNavigate]);

  const handleUpdateDirection = useCallback((defaultDirection: StudyDirection) => {
    setSettings((prev) => ({ ...prev, defaultDirection }));
  }, []);

  const handleToggleMode = useCallback((mode: StudyMode) => {
    setSettings((prev) => {
      const nextValue = !prev.enabledModes[mode];
      const updated = { ...prev.enabledModes, [mode]: nextValue };
      if (!updated.vocab && !updated.writing && !updated.listening) {
        return prev;
      }
      return {
        ...prev,
        enabledModes: updated,
      };
    });
  }, []);

  const handleTogglePinyin = useCallback(() => {
    setSettings((prev) => ({ ...prev, showPinyin: !prev.showPinyin }));
  }, []);

  const handleUpdateThemeAccent = useCallback(
    (themeAccent: UserSettings['themeAccent']) => {
      setSettings((prev) => ({ ...prev, themeAccent }));
    },
    []
  );

  const handleUpdateUiLanguage = useCallback((uiLanguage: UiLanguage) => {
    setSettings((prev) => ({ ...prev, uiLanguage }));
  }, []);

  const uiLang: UiLanguage = settings.uiLanguage ?? 'en';

  const handleRateCard = useCallback(
    (cardId: string, rating: ReviewRating, direction: StudyDirection = 'zh-to-en') => {
      const norm = normalizeRatingKey(rating) ?? '1';
      const ratingNum = Number(norm);
      const targetCard = cards.find((c) => c.id === cardId);
      const now = new Date();
      const todayKey = getLocalDateKey(now);
      const yesterdayKey = getLocalDateKey(addLocalDays(now, -1));
      const dueCount = countDueSrsCards(srsMap, now);

      setSrsMap((prev) => {
        const current = getCardSrsForDirection(prev, cardId, direction);
        const updated = computeNextSrsState(current, norm, targetCard, now);
        const key = getSrsStateKey(cardId, direction);
        return { ...prev, [key]: updated };
      });

      setCards((prev) =>
        prev.map((c) =>
          c.id === cardId
            ? {
                ...c,
                lastRating: norm,
                learned: ratingNum >= 4 ? true : ratingNum <= 2 ? false : c.learned,
              }
            : c
        )
      );

      setStats((prev) => {
        const synced = syncStatsForToday(prev, now, dueCount);
        const isCorrect = ratingNum >= 3;
        const nextTodayLearned = synced.todayLearned + 1;
        const nextTodayCorrect = synced.todayCorrect + (isCorrect ? 1 : 0);
        const nextTodayWrong = synced.todayWrong + (isCorrect ? 0 : 1);
        const nextDueToday = Math.max(0, synced.dueToday - 1);
        const nextTotalReviews = (synced.totalReviews ?? 0) + 1;

        const prevCounts = normalizeRatingCounts(synced.ratingCounts);
        const nextRatingCounts: Record<RatingKey, number> = {
          ...prevCounts,
          [norm]: prevCounts[norm] + 1,
        };

        const prevTodayRecord = synced.dailyHistory?.[todayKey] ?? {
          reviewed: 0,
          correct: 0,
          wrong: 0,
        };
        const nextDailyHistory: Record<string, DailyStudyRecord> = {
          ...(synced.dailyHistory ?? {}),
          [todayKey]: {
            reviewed: prevTodayRecord.reviewed + 1,
            correct: prevTodayRecord.correct + (isCorrect ? 1 : 0),
            wrong: prevTodayRecord.wrong + (isCorrect ? 0 : 1),
          },
        };

        let nextStreakDays: number;
        if (synced.lastStudyDate === todayKey) {
          nextStreakDays = Math.max(1, synced.streakDays);
        } else if (synced.lastStudyDate === yesterdayKey) {
          nextStreakDays = synced.streakDays + 1;
        } else {
          nextStreakDays = 1;
        }

        const nextActivityGrid = buildActivityGrid(nextDailyHistory, now);
        const nextWeeklyAccuracy = computeWeeklyAccuracy(
          nextDailyHistory,
          nextTodayCorrect,
          nextTodayLearned,
          now
        );

        return {
          ...synced,
          streakDays: nextStreakDays,
          lastStudyDate: todayKey,
          todayLearned: nextTodayLearned,
          todayCorrect: nextTodayCorrect,
          todayWrong: nextTodayWrong,
          dueToday: nextDueToday,
          totalReviews: nextTotalReviews,
          ratingCounts: nextRatingCounts,
          dailyHistory: nextDailyHistory,
          activityGrid: nextActivityGrid,
          weeklyAccuracy: nextWeeklyAccuracy,
        };
      });
    },
    [cards, srsMap]
  );

  const handleCompletePlacement = useCallback(
    (result: PlacementResult) => {
      const calibratedSrs = applyPlacementCalibration(cards, srsMap, result);
      setPlacement(result);
      setSrsMap(calibratedSrs);
      setCards((prev) =>
        prev.map((c) => {
          const st = calibratedSrs[c.id];
          return st?.mastered ? { ...c, learned: true, lastRating: st.lastRating } : c;
        })
      );
      setShowPlacementModal(false);

      const recommendedDeck =
        result.recommendedHskLevel >= 2 ? 'hsk2-words' : 'cantonese-bridge';
      setSelectedDeckId(recommendedDeck);
      setNavTransition('push');
      setActiveSection('study');
    },
    [cards, srsMap]
  );

  const handleCreateDeck = useCallback(
    (
      title: string,
      category: string,
      theme: DeckTheme,
      illustration: DeckIllustrationType
    ) => {
      const newDeckId = `deck-${Date.now()}`;
      const newDeck: Deck = {
        id: newDeckId,
        title,
        subtitle: 'Custom Study Deck',
        category,
        theme,
        illustration,
      };
      setDecks((prev) => [...prev, newDeck]);

      const starterCard: Flashcard = {
        id: `c-${Date.now()}`,
        deckId: newDeckId,
        hanzi: '学习',
        traditional: '學習',
        pinyin: 'xuéxí',
        english: 'to learn / to study',
        german: 'lernen / studieren',
        grammar: 'Verb',
        level: category,
        hskLevel: 1,
        mode: 'vocab',
        cantoneseBridge: 'simplified_diff',
        illustration: 'flower',
        learned: false,
      };
      setCards((prev) => [...prev, starterCard]);
    },
    []
  );

  const handleAddCard = useCallback((cardData: Omit<Flashcard, 'id'>) => {
    const newCard: Flashcard = {
      ...cardData,
      id: `c-${Date.now()}`,
    };
    setCards((prev) => [...prev, newCard]);
    setStats((prev) => ({ ...prev, dueToday: prev.dueToday + 1 }));
  }, []);

  const handleResetDemoData = useCallback(() => {
    setDecks(INITIAL_DECKS);
    setCards(INITIAL_CARDS);
    setSettings(INITIAL_SETTINGS);
    setStats(INITIAL_STATS);
    setSrsMap({});
    setPlacement(INITIAL_PLACEMENT);
    setSelectedDeckId('cantonese-bridge');
  }, []);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#F8F1E7] text-[#49352D]">
      <DesktopSidebar
        activeSection={activeSection}
        onNavigate={handleNavigate}
        uiLanguage={uiLang}
      />

      <main
        className={`flex-1 overflow-y-auto md:px-8 md:py-8 ${
          activeSection === 'study'
            ? 'px-3 pt-3 pb-6'
            : 'px-4 pt-5 pb-24'
        }`}
      >
        <div
          key={activeSection}
          className={
            navTransition === 'push'
              ? 'view-push'
              : navTransition === 'pop'
              ? 'view-pop'
              : 'view-enter'
          }
        >
          {activeSection === 'home' && (
            <HomeDashboard
              decks={decks}
              cards={cards}
              stats={stats}
              srsMap={srsMap}
              placement={placement}
              uiLanguage={uiLang}
              onStartStudy={(deckId) => handleStartStudy(deckId, 'all', false)}
              onOpenDeckDetail={handleOpenDeckDetail}
              onOpenDecks={() => handleNavigate('decks', 'push')}
              onOpenPlacement={() => setShowPlacementModal(true)}
            />
          )}

          {activeSection === 'study' && (
            <StudySection
              decks={decks}
              cards={cards}
              srsMap={srsMap}
              selectedDeckId={selectedDeckId}
              initialModeFilter={studyInitialMode}
              onSelectDeck={setSelectedDeckId}
              settings={settings}
              onTogglePinyin={handleTogglePinyin}
              onRateCard={handleRateCard}
              onBackHome={handleBackFromStudy}
              onOpenSettings={() => handleNavigate('settings', 'push')}
              onDeckMenuOpenChange={setStudyMenuOpen}
              closeDeckMenuRef={closeStudyMenuRef}
            />
          )}

          {activeSection === 'decks' && (
            <DecksSection
              decks={decks}
              cards={cards}
              srsMap={srsMap}
              selectedDeckId={activeDeckDetailId}
              onSelectDeckDetail={(deckId) => {
                setActiveDeckDetailId(deckId);
                window.scrollTo(0, 0);
              }}
              studyDirection={settings.defaultDirection}
              onUpdateDirection={handleUpdateDirection}
              uiLanguage={uiLang}
              onStartDeckStudy={(deckId, mode) =>
                handleStartStudy(deckId, mode ?? 'all', true)
              }
              onCreateDeck={handleCreateDeck}
              onAddCard={handleAddCard}
              onModalOpenChange={setDecksModalOpen}
              closeTopModalRef={closeDecksModalRef}
            />
          )}

          {activeSection === 'progress' && (
            <ProgressSection
              decks={decks}
              cards={cards}
              stats={stats}
              srsMap={srsMap}
              uiLanguage={uiLang}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsSection
              settings={settings}
              onUpdateDirection={handleUpdateDirection}
              onToggleMode={handleToggleMode}
              onTogglePinyin={handleTogglePinyin}
              onUpdateThemeAccent={handleUpdateThemeAccent}
              onUpdateUiLanguage={handleUpdateUiLanguage}
              onResetDemoData={handleResetDemoData}
            />
          )}
        </div>
      </main>

      {activeSection !== 'study' && (
        <MobileBottomNav
          activeSection={activeSection}
          onNavigate={handleNavigate}
          uiLanguage={uiLang}
        />
      )}

      <PlacementQuizModal
        open={showPlacementModal}
        questions={PLACEMENT_QUESTIONS}
        uiLanguage={uiLang}
        onClose={() => setShowPlacementModal(false)}
        onComplete={handleCompletePlacement}
      />
    </div>
  );
}
