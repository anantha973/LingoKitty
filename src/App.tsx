/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback } from 'react';
import {
  AppSection,
  CardSrsState,
  Deck,
  DeckIllustrationType,
  DeckTheme,
  Flashcard,
  PlacementResult,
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

export default function App() {
  const [activeSection, setActiveSection] = useState<AppSection>('home');
  const [decks, setDecks] = useState<Deck[]>(() => loadMergedDecks());
  const [cards, setCards] = useState<Flashcard[]>(() => loadMergedCards());
  const [settings, setSettings] = useState<UserSettings>(() => loadMigratedSettings());
  const [stats, setStats] = useState<StudyStats>(() =>
    loadFromStorage(STORAGE_KEYS.STATS, INITIAL_STATS)
  );
  const [srsMap, setSrsMap] = useState<Record<string, CardSrsState>>(() =>
    loadFromStorage(STORAGE_KEYS.SRS, {})
  );
  const [placement, setPlacement] = useState<PlacementResult>(() =>
    loadFromStorage(STORAGE_KEYS.PLACEMENT, INITIAL_PLACEMENT)
  );

  const [selectedDeckId, setSelectedDeckId] = useState<string>('cantonese-bridge');
  const [activeDeckDetailId, setActiveDeckDetailId] = useState<string | null>(null);
  const [studyInitialMode, setStudyInitialMode] = useState<SessionModeFilter>('all');
  const [studyReturnToDetail, setStudyReturnToDetail] = useState(false);
  const [showPlacementModal, setShowPlacementModal] = useState(false);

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
      setActiveSection('study');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleOpenDeckDetail = useCallback((deckId: string) => {
    setActiveDeckDetailId(deckId);
    setActiveSection('decks');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleNavigate = useCallback((section: AppSection) => {
    if (section === 'decks') {
      setActiveDeckDetailId(null);
    }
    if (section === 'study') {
      setStudyReturnToDetail(false);
    }
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleBackFromStudy = useCallback(() => {
    if (studyReturnToDetail && selectedDeckId) {
      setActiveDeckDetailId(selectedDeckId);
      setActiveSection('decks');
    } else {
      setActiveSection('home');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [studyReturnToDetail, selectedDeckId]);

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

      setSrsMap((prev) => {
        const current = getCardSrsForDirection(prev, cardId, direction);
        const updated = computeNextSrsState(current, norm, targetCard);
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
        const isCorrect = ratingNum >= 3;
        const nextTodayLearned = prev.todayLearned + 1;
        const nextTodayCorrect = isCorrect ? prev.todayCorrect + 1 : prev.todayCorrect;
        const nextTodayWrong = !isCorrect ? prev.todayWrong + 1 : prev.todayWrong;
        const nextDueToday = Math.max(0, prev.dueToday - 1);
        const nextAccuracy = Math.round((nextTodayCorrect / nextTodayLearned) * 100);

        return {
          ...prev,
          todayLearned: nextTodayLearned,
          todayCorrect: nextTodayCorrect,
          todayWrong: nextTodayWrong,
          dueToday: nextDueToday,
          weeklyAccuracy: nextAccuracy,
        };
      });
    },
    [cards]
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
            onOpenDecks={() => handleNavigate('decks')}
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
            onOpenSettings={() => handleNavigate('settings')}
          />
        )}

        {activeSection === 'decks' && (
          <DecksSection
            decks={decks}
            cards={cards}
            srsMap={srsMap}
            selectedDeckId={activeDeckDetailId}
            onSelectDeckDetail={setActiveDeckDetailId}
            studyDirection={settings.defaultDirection}
            onUpdateDirection={handleUpdateDirection}
            uiLanguage={uiLang}
            onStartDeckStudy={(deckId, mode) =>
              handleStartStudy(deckId, mode ?? 'all', true)
            }
            onCreateDeck={handleCreateDeck}
            onAddCard={handleAddCard}
          />
        )}

        {activeSection === 'progress' && (
          <ProgressSection
            decks={decks}
            cards={cards}
            stats={stats}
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
      </main>

      {activeSection !== 'study' && (
        <MobileBottomNav
          activeSection={activeSection}
          onNavigate={handleNavigate}
          uiLanguage={uiLang}
        />
      )}

      {showPlacementModal && (
        <PlacementQuizModal
          questions={PLACEMENT_QUESTIONS}
          uiLanguage={uiLang}
          onClose={() => setShowPlacementModal(false)}
          onComplete={handleCompletePlacement}
        />
      )}
    </div>
  );
}
