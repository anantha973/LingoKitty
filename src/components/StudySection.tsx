import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Shuffle,
  Settings,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Pencil,
  Headphones,
  Volume2,
  Eye,
  Check,
  X,
  Play,
  Keyboard,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import {
  CantoneseBridgeKind,
  CardSrsState,
  Deck,
  Flashcard,
  RatingKey,
  ReviewRating,
  SessionModeFilter,
  StudyDirection,
  StudyMode,
  UserSettings,
} from '../types';
import { useMandarinSpeech } from '../hooks/useMandarinSpeech';
import {
  applyLoopRating,
  cardSupportsMode,
  computeDeckLoopProgressPct,
  createInitialDeckLoopState,
  DeckLoopState,
  getSupportedModesForCard,
  makeModeItemId,
  normalizeStudyDirection,
} from '../utils/confidenceLoopEngine';
import { AnimatedMascotScene } from './AnimatedMascotScene';
import { getUiStrings } from '../data/uiStrings';
import {
  CollapsibleRow,
  ScaleProgressBar,
  SlidingPillSwitcher,
} from './MotionPrimitives';

interface StudySectionProps {
  decks: Deck[];
  cards: Flashcard[];
  srsMap: Record<string, CardSrsState>;
  selectedDeckId: string;
  initialModeFilter?: SessionModeFilter;
  onSelectDeck: (deckId: string) => void;
  settings: UserSettings;
  onTogglePinyin: () => void;
  onRateCard: (cardId: string, rating: ReviewRating, direction: StudyDirection) => void;
  onBackHome: () => void;
  onOpenSettings: () => void;
  onDeckMenuOpenChange?: (open: boolean) => void;
  closeDeckMenuRef?: React.MutableRefObject<(() => boolean) | null>;
}

interface StudyQueueItem {
  itemId: string;
  card: Flashcard;
  mode: StudyMode;
}

type RevealStage = 0 | 1 | 2;

function normalizeHanziForCheck(value: string): string {
  return value
    .replace(/[\s，。！？、；：“”‘’（）()《》〈〉·…—,.!?;:'"-]/g, '')
    .trim();
}

const CONFIDENCE_STYLE_MAP: Record<RatingKey, string> = {
  '1': 'bg-[#FAD7DC] hover:bg-[#F4B5BE] border-[#E598A4] text-[#49352D]',
  '2': 'bg-[#FBE7D3] hover:bg-[#F5D6B8] border-[#E5BE96] text-[#49352D]',
  '3': 'bg-[#F3E9DC] hover:bg-[#E6D7C8] border-[#D8C5B4] text-[#49352D]',
  '4': 'bg-[#E5EFD9] hover:bg-[#D5E5C2] border-[#B4C89D] text-[#3F5232]',
  '5': 'bg-[#DCE8CE] hover:bg-[#C8D9B5] border-[#96B07E] text-[#2F4222]',
};

export const StudySection: React.FC<StudySectionProps> = ({
  decks,
  cards,
  srsMap,
  selectedDeckId,
  initialModeFilter = 'all',
  onSelectDeck,
  settings,
  onTogglePinyin,
  onRateCard,
  onBackHome,
  onOpenSettings,
  onDeckMenuOpenChange,
  closeDeckMenuRef,
}) => {
  const t = getUiStrings(settings.uiLanguage ?? 'en').study;
  const activeDirection = normalizeStudyDirection(settings.defaultDirection);
  const [activeModeFilter, setActiveModeFilter] = useState<SessionModeFilter>(initialModeFilter);
  const [revealStage, setRevealStage] = useState<RevealStage>(0);
  const [showFrontGermanHint, setShowFrontGermanHint] = useState(false);
  const isRevealed = revealStage >= 1;
  const [isShuffled, setIsShuffled] = useState(false);
  const [slowAudio, setSlowAudio] = useState(false);
  const [writingInput, setWritingInput] = useState('');
  const [writingSubmitted, setWritingSubmitted] = useState(false);
  const [showDeckMenu, setShowDeckMenu] = useState(false);
  const [sessionSeed, setSessionSeed] = useState(0);
  const [lastInputMode, setLastInputMode] = useState<'pointer' | 'keyboard'>('pointer');
  const [handoffDirection, setHandoffDirection] = useState<'next' | 'prev'>('next');
  const [cardTransitionSeq, setCardTransitionSeq] = useState(0);
  const [cardHistory, setCardHistory] = useState<DeckLoopState[]>([]);

  const cardSurfaceRef = useRef<HTMLDivElement>(null);
  const dragHintLeftRef = useRef<HTMLDivElement>(null);
  const dragHintRightRef = useRef<HTMLDivElement>(null);
  const isFlingingRef = useRef(false);
  const flingTimerRef = useRef<number | null>(null);
  const wheelCooldownRef = useRef(0);
  const touchTrackRef = useRef<{
    id: number;
    startY: number;
    startX: number;
    startTime: number;
    axis: 'none' | 'x' | 'y';
  } | null>(null);
  const writingInputRef = useRef<HTMLInputElement>(null);
  const deckMenuRef = useRef<HTMLDivElement>(null);
  const { speak, stopSpeech, prefetchAudio, isSpeaking, isLoadingAudio } =
    useMandarinSpeech();

  const isInstantInput = lastInputMode === 'keyboard';

  useEffect(() => {
    return () => {
      if (flingTimerRef.current !== null) {
        window.clearTimeout(flingTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setActiveModeFilter(initialModeFilter);
  }, [initialModeFilter]);

  useEffect(() => {
    onDeckMenuOpenChange?.(showDeckMenu);
  }, [showDeckMenu, onDeckMenuOpenChange]);

  useEffect(() => {
    if (!closeDeckMenuRef) return;
    closeDeckMenuRef.current = () => {
      if (showDeckMenu) {
        setShowDeckMenu(false);
        return true;
      }
      return false;
    };
    return () => {
      closeDeckMenuRef.current = null;
    };
  }, [showDeckMenu, closeDeckMenuRef]);

  useEffect(() => {
    if (!showDeckMenu) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (deckMenuRef.current && !deckMenuRef.current.contains(e.target as Node)) {
        setShowDeckMenu(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowDeckMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [showDeckMenu]);

  const currentDeck = useMemo(
    () => decks.find((d) => d.id === selectedDeckId) || decks[0],
    [decks, selectedDeckId]
  );

  const deckCards = useMemo(
    () => cards.filter((c) => c.deckId === currentDeck.id),
    [cards, currentDeck.id]
  );

  // Build study queue items:
  // - In 'all' mode, expand each card across all supported & enabled modes (vocab, writing, listening)
  //   so All Modes genuinely mixes every practice type rather than showing vocab only.
  // - In single-mode filters, pair eligible cards with that chosen mode.
  const studyItems = useMemo<StudyQueueItem[]>(() => {
    if (activeModeFilter === 'all') {
      const items: StudyQueueItem[] = [];
      for (const card of deckCards) {
        const modes = getSupportedModesForCard(card, settings.enabledModes);
        for (const mode of modes) {
          items.push({
            itemId: makeModeItemId(card.id, mode),
            card,
            mode,
          });
        }
      }
      return items;
    }

    const filtered = deckCards.filter((card) =>
      cardSupportsMode(card, activeModeFilter)
    );
    const baseCards = filtered.length > 0 ? filtered : deckCards;
    return baseCards.map((card) => ({
      itemId: makeModeItemId(card.id, activeModeFilter),
      card,
      mode: activeModeFilter,
    }));
  }, [deckCards, activeModeFilter, settings.enabledModes]);

  const itemById = useMemo(() => {
    const map = new Map<string, StudyQueueItem>();
    for (const item of studyItems) map.set(item.itemId, item);
    return map;
  }, [studyItems]);

  const bridgeMap = useMemo(() => {
    const map: Record<string, CantoneseBridgeKind | undefined> = {};
    for (const item of studyItems) {
      map[item.itemId] = item.card.cantoneseBridge;
    }
    return map;
  }, [studyItems]);

  const activeShuffleSeed =
    activeModeFilter === 'all'
      ? `all-mix-${currentDeck.id}-${sessionSeed}-${isShuffled ? 'rand' : 'mix'}`
      : isShuffled
      ? `shuffle-${currentDeck.id}-${activeModeFilter}-${sessionSeed}`
      : undefined;

  // Confidence-loop state (achsoo reference engine)
  const [loopState, setLoopState] = useState<DeckLoopState>(() =>
    createInitialDeckLoopState(
      currentDeck.id,
      studyItems.map((item) => item.itemId),
      srsMap,
      bridgeMap,
      undefined,
      settings.defaultDirection,
      activeShuffleSeed,
      isShuffled
    )
  );

  // Re-initialize confidence loop when deck, mode filter, shuffle, enabled modes, or manual restart changes
  useEffect(() => {
    setLoopState(
      createInitialDeckLoopState(
        currentDeck.id,
        studyItems.map((item) => item.itemId),
        srsMap,
        bridgeMap,
        undefined,
        settings.defaultDirection,
        activeShuffleSeed,
        isShuffled
      )
    );
    setRevealStage(0);
    setShowFrontGermanHint(false);
    setWritingInput('');
    setWritingSubmitted(false);
    setCardHistory([]);
    setCardTransitionSeq(0);
    setHandoffDirection('next');
    stopSpeech();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentDeck.id,
    activeModeFilter,
    isShuffled,
    settings.defaultDirection,
    settings.enabledModes.vocab,
    settings.enabledModes.writing,
    settings.enabledModes.listening,
    sessionSeed,
  ]);

  const currentItem = loopState.currentCardId
    ? itemById.get(loopState.currentCardId)
    : undefined;
  const currentCard = currentItem?.card;

  const effectiveMode: StudyMode =
    currentItem?.mode ??
    (activeModeFilter === 'all'
      ? currentCard?.mode ?? 'vocab'
      : activeModeFilter);

  // Reset per-card UI and prefetch next card's audio
  useEffect(() => {
    setRevealStage(0);
    setShowFrontGermanHint(false);
    setWritingInput('');
    setWritingSubmitted(false);
    stopSpeech();

    if (currentCard?.audioUrl) {
      prefetchAudio(currentCard.audioUrl);
    }
    const nextCandidateId =
      loopState.activePool.find((id) => id !== loopState.currentCardId) ??
      loopState.waitingQueue[0];
    const nextCard = nextCandidateId ? itemById.get(nextCandidateId)?.card : undefined;
    if (nextCard?.audioUrl) {
      prefetchAudio(nextCard.audioUrl);
    }
  }, [
    loopState.currentCardId,
    loopState.virtualClock,
    currentCard?.audioUrl,
    loopState.activePool,
    loopState.waitingQueue,
    itemById,
    prefetchAudio,
    stopSpeech,
  ]);

  const playCurrentMandarin = (forceSlow?: boolean) => {
    if (!currentCard) return;
    speak(currentCard.hanzi, {
      audioUrl: currentCard.audioUrl,
      slowUrl: currentCard.audioSlowUrl,
      slow: forceSlow ?? slowAudio,
    });
  };

  const playExampleSentence = (
    ex: NonNullable<Flashcard['exampleSentence']>
  ) => {
    speak(ex.hanzi, {
      audioUrl: ex.audioUrl,
      slow: slowAudio,
    });
  };

  const handleSelectModeFilter = (mode: SessionModeFilter) => {
    setActiveModeFilter(mode);
  };

  const handleToggleShuffle = () => {
    setIsShuffled((prev) => !prev);
    setSessionSeed((s) => s + 1);
  };

  const handleSkipNext = () => {
    // Treat skip as a soft rate '3' inside the loop without altering SRS mastery
    if (!currentItem) return;
    setLastInputMode('pointer');
    setHandoffDirection('next');
    setCardHistory((prev) => [...prev.slice(-19), loopState]);
    setLoopState((prev) => applyLoopRating(prev, currentItem.itemId, '3'));
    setCardTransitionSeq((seq) => seq + 1);
  };

  const handleGoPreviousOrRequeue = () => {
    if (!currentItem) return;
    setLastInputMode('pointer');
    setHandoffDirection('prev');
    if (cardHistory.length > 0) {
      const previousState = cardHistory[cardHistory.length - 1];
      setCardHistory((prev) => prev.slice(0, -1));
      setLoopState(previousState);
    } else {
      // No prior card yet — softly re-queue this card for sooner review
      setLoopState((prev) => applyLoopRating(prev, currentItem.itemId, '2'));
    }
    setCardTransitionSeq((seq) => seq + 1);
  };

  const handleCheckWriting = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLastInputMode('pointer');
    setWritingSubmitted(true);
    setRevealStage(1);
    playCurrentMandarin();
  };

  const handleRevealAnswer = (modality: 'pointer' | 'keyboard' = 'pointer') => {
    setLastInputMode(modality);
    setRevealStage(1);
    if (currentCard && effectiveMode === 'listening') {
      playCurrentMandarin();
    }
  };

  const handleRevealDetails = (modality: 'pointer' | 'keyboard' = 'pointer') => {
    setLastInputMode(modality);
    setRevealStage(2);
  };

  const handleRateAndAdvance = (
    rating: RatingKey,
    modality: 'pointer' | 'keyboard' = 'pointer'
  ) => {
    if (!currentCard || !currentItem) return;
    setLastInputMode(modality);
    setHandoffDirection('next');
    setCardHistory((prev) => [...prev.slice(-19), loopState]);
    onRateCard(currentCard.id, rating, settings.defaultDirection);
    setLoopState((prev) => applyLoopRating(prev, currentItem.itemId, rating));
    setCardTransitionSeq((seq) => seq + 1);
  };

  const currentCardHasExtraDetails = useMemo(() => {
    if (!currentCard) return false;
    const hasEx = Boolean(currentCard.exampleSentence);
    const hasNote = Boolean(
      (settings.uiLanguage === 'de' && currentCard.bridgeNoteDe) ||
        currentCard.bridgeNote
    );
    const hasDe = Boolean(
      currentCard.english &&
        currentCard.german &&
        currentCard.german !== currentCard.english
    );
    return hasEx || hasNote || hasDe;
  }, [currentCard, settings.uiLanguage]);

  // Keyboard shortcuts (Space/Enter: 1st press meaning -> 2nd press details, 1-5 to rate) — always 0ms instant
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (!currentCard || loopState.phase === 'done') return;

      if (e.code === 'Space' || e.key === 'Enter') {
        if (revealStage === 0) {
          e.preventDefault();
          handleRevealAnswer('keyboard');
        } else if (revealStage === 1 && currentCardHasExtraDetails) {
          e.preventDefault();
          handleRevealDetails('keyboard');
        }
      } else if (revealStage >= 1 && ['1', '2', '3', '4', '5'].includes(e.key)) {
        e.preventDefault();
        handleRateAndAdvance(e.key as RatingKey, 'keyboard');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCard, revealStage, currentCardHasExtraDetails, loopState.phase, settings.defaultDirection]);

  const getCornerMascot = (card: Flashcard, mode: StudyMode) => {
    if (mode === 'writing') return 'artistKitty' as const;
    if (mode === 'listening') {
      return slowAudio ? ('singingRain' as const) : ('musicMakers' as const);
    }
    return card.cantoneseBridge === 'non_cognate' ||
      card.cantoneseBridge === 'false_friend'
      ? ('sweetheartKitty' as const)
      : ('readerKitty' as const);
  };

  const getModeMeta = (mode: StudyMode) => {
    switch (mode) {
      case 'vocab':
        return {
          label: t.badgeVocab,
          iconColor: 'text-[#C86D7A]',
          hairlineColor: 'border-[#E6D7C8]/75',
          icon: BookOpen,
        };
      case 'writing':
        return {
          label: t.badgeWriting,
          iconColor: 'text-[#6A8158]',
          hairlineColor: 'border-[#D2DEC6]/85',
          icon: Pencil,
        };
      case 'listening':
        return {
          label: t.badgeListening,
          iconColor: 'text-[#A4678E]',
          hairlineColor: 'border-[#E6C9D8]/80',
          icon: Headphones,
        };
    }
  };

  const modeCounts = useMemo(() => {
    const vocabCount = deckCards.filter((c) => cardSupportsMode(c, 'vocab')).length;
    const writingCount = deckCards.filter((c) => cardSupportsMode(c, 'writing')).length;
    const listeningCount = deckCards.filter((c) => cardSupportsMode(c, 'listening')).length;
    const allCount = deckCards.reduce(
      (sum, c) => sum + getSupportedModesForCard(c, settings.enabledModes).length,
      0
    );
    return {
      all: allCount,
      vocab: vocabCount,
      writing: writingCount,
      listening: listeningCount,
    };
  }, [deckCards, settings.enabledModes]);

  const progressPct = computeDeckLoopProgressPct(loopState);

  return (
    <div className="w-full max-w-4xl mx-auto">
      <div className="bg-[#FDF7F0] border border-[#E6D7C8] rounded-3xl p-3.5 sm:p-6 shadow-xs">
        {/* Compact Single-Row Study Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              onClick={onBackHome}
              aria-label={t.backOverview}
              className="pressable-sm w-10 h-10 shrink-0 rounded-xl bg-[#FFFDF9] border border-[#E6D7C8] flex items-center justify-center text-[#49352D] hover:bg-[#F5E9DC] cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div className="relative min-w-0 flex-1 max-w-[230px] sm:max-w-[340px]" ref={deckMenuRef}>
              <button
                type="button"
                onClick={() => setShowDeckMenu((prev) => !prev)}
                aria-expanded={showDeckMenu}
                aria-haspopup="listbox"
                title={t.switchDeck}
                className="pressable w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E6D7C8] hover:border-[#D6C1B0] flex items-center justify-between gap-1.5 text-left cursor-pointer"
              >
                <span className="text-sm font-bold text-[#49352D] truncate">
                  {currentDeck.title}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-[#8C7568] shrink-0 transition-transform duration-180 ease-out ${
                    showDeckMenu ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <div
                role="listbox"
                aria-label={t.switchDeck}
                aria-hidden={!showDeckMenu}
                data-state={showDeckMenu ? 'open' : 'closed'}
                className="popover-surface absolute left-0 top-full mt-1.5 z-40 w-64 sm:w-72 max-h-72 overflow-y-auto rounded-2xl bg-[#FFFDF9] border border-[#E6D7C8] shadow-lg p-1.5 space-y-0.5"
              >
                {decks.map((d) => {
                  const isSelected = d.id === currentDeck.id;
                  const count = cards.filter((c) => c.deckId === d.id).length;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      role="option"
                      tabIndex={showDeckMenu ? 0 : -1}
                      aria-selected={isSelected}
                      onClick={() => {
                        setLastInputMode('pointer');
                        onSelectDeck(d.id);
                        setActiveModeFilter('all');
                        setShowDeckMenu(false);
                      }}
                      className={`pressable w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 cursor-pointer ${
                        isSelected
                          ? 'bg-[#FAD7DC]/60 text-[#49352D]'
                          : 'text-[#6B5344] hover:bg-[#F5EBE0]'
                      }`}
                    >
                      <span className="text-xs sm:text-sm font-bold truncate">
                        {d.title}
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] font-semibold text-[#8C7568] tabular-nums">
                          {count}
                        </span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#C86D7A]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setSlowAudio((prev) => !prev)}
              aria-label={slowAudio ? t.slowMode : t.normalMode}
              title={slowAudio ? t.slowMode : t.normalMode}
              className={`pressable-sm min-h-[40px] px-2.5 rounded-xl border text-xs font-bold tabular-nums cursor-pointer whitespace-nowrap ${
                slowAudio
                  ? 'bg-[#E3ECD6] border-[#A9B99A] text-[#3F5232]'
                  : 'bg-[#FFFDF9] border-[#E6D7C8] text-[#6B5344] hover:text-[#49352D]'
              }`}
            >
              {slowAudio ? t.speedSlowShort : t.speedNormalShort}
            </button>

            <button
              onClick={handleToggleShuffle}
              aria-label="Shuffle cards"
              title="Shuffle"
              className={`pressable-sm w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer ${
                isShuffled
                  ? 'bg-[#FAD7DC] border-[#E98F9C] text-[#49352D]'
                  : 'bg-[#FFFDF9] border-[#E6D7C8] text-[#6B5344] hover:bg-[#F5E9DC]'
              }`}
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              onClick={onOpenSettings}
              aria-label="Settings"
              title="Settings"
              className="pressable-sm w-10 h-10 rounded-xl bg-[#FFFDF9] border border-[#E6D7C8] flex items-center justify-center text-[#6B5344] hover:bg-[#F5E9DC] cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Single-Row Non-Wrapping Mode Filter Strip with Sliding Pill */}
        <SlidingPillSwitcher<SessionModeFilter>
          value={activeModeFilter}
          onChange={handleSelectModeFilter}
          role="tablist"
          ariaLabel={t.modeBtn}
          containerClassName="mt-2.5 flex flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar rounded-full bg-[#F4EAE0] border border-[#E6D7C8] p-1"
          indicatorBaseClassName="rounded-full border shadow-2xs"
          options={[
            {
              value: 'all',
              indicatorClassName: 'bg-[#49352D] border-[#49352D]',
              buttonClassName: `pressable flex-1 min-w-fit inline-flex items-center justify-center px-2.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                activeModeFilter === 'all'
                  ? 'text-[#FFF9F1]'
                  : 'text-[#6B5344] hover:text-[#49352D]'
              }`,
              renderContent: () => (
                <span>
                  {t.allShort} ({modeCounts.all})
                </span>
              ),
            },
            {
              value: 'vocab',
              disabled: modeCounts.vocab === 0,
              indicatorClassName: 'bg-[#FAD7DC] border-[#E598A4]',
              buttonClassName: `pressable flex-1 min-w-fit inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 tabular-nums ${
                modeCounts.vocab === 0
                  ? 'text-[#A8968A] cursor-not-allowed'
                  : activeModeFilter === 'vocab'
                  ? 'text-[#49352D] cursor-pointer'
                  : 'text-[#6B5344] hover:text-[#49352D] cursor-pointer'
              }`,
              renderContent: () => (
                <>
                  <BookOpen className="w-3 h-3 text-[#C86D7A] shrink-0 hidden sm:inline" />
                  <span>
                    {t.vocabShort} ({modeCounts.vocab})
                  </span>
                </>
              ),
            },
            {
              value: 'writing',
              disabled: modeCounts.writing === 0,
              indicatorClassName: 'bg-[#E2ECD5] border-[#A9B99A]',
              buttonClassName: `pressable flex-1 min-w-fit inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 tabular-nums ${
                modeCounts.writing === 0
                  ? 'text-[#A8968A] cursor-not-allowed'
                  : activeModeFilter === 'writing'
                  ? 'text-[#49352D] cursor-pointer'
                  : 'text-[#6B5344] hover:text-[#49352D] cursor-pointer'
              }`,
              renderContent: () => (
                <>
                  <Pencil className="w-3 h-3 text-[#6A7F5B] shrink-0 hidden sm:inline" />
                  <span>
                    {t.writeShort} ({modeCounts.writing})
                  </span>
                </>
              ),
            },
            {
              value: 'listening',
              disabled: modeCounts.listening === 0,
              indicatorClassName: 'bg-[#F5DCEB] border-[#D8A7C4]',
              buttonClassName: `pressable flex-1 min-w-fit inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 tabular-nums ${
                modeCounts.listening === 0
                  ? 'text-[#A8968A] cursor-not-allowed'
                  : activeModeFilter === 'listening'
                  ? 'text-[#49352D] cursor-pointer'
                  : 'text-[#6B5344] hover:text-[#49352D] cursor-pointer'
              }`,
              renderContent: () => (
                <>
                  <Headphones className="w-3 h-3 text-[#A4678E] shrink-0 hidden sm:inline" />
                  <span>
                    {t.listenShort} ({modeCounts.listening})
                  </span>
                </>
              ),
            },
          ]}
        />

        {/* Slim Single-Line Progress Row (GPU-composited scaleX) */}
        <div className="mt-2.5 flex items-center gap-2.5">
          <div className="flex-1">
            <ScaleProgressBar
              percent={progressPct}
              minNonZeroPct={4}
              trackClassName="bg-[#EADFD3]"
              fillClassName="bg-[#E58F9D]"
              heightClassName="h-2"
            />
          </div>
          <span className="text-[11px] sm:text-xs font-bold text-[#6B5344] tabular-nums shrink-0 whitespace-nowrap">
            {loopState.phase === 'sweep'
              ? `${t.finalCheck} ${loopState.sweepPassedIds.length}/${loopState.finalCheckTotal}`
              : `${loopState.clearedIds.length} / ${loopState.orderedCardIds.length} · ${progressPct}%`}
          </span>
        </div>

        {/* Done State — Rare Celebration Stagger */}
        {loopState.phase === 'done' || !currentCard ? (
          <div className="mt-6 bg-[#FFFDF9] border-2 border-[#C9D6B8] rounded-3xl p-8 text-center">
            <div className="stagger-item mx-auto flex justify-center mb-3">
              <AnimatedMascotScene
                mascot="graduationDuo"
                className="w-40 h-32"
                accents={['starGold', 'sparkleFour', 'heartPink']}
                orbit="twinkle"
                celebrateTrigger="round-done"
                idleMotion="float"
              />
            </div>
            <h2 className="stagger-item text-xl font-bold text-[#49352D]">
              {t.roundDoneTitle}
            </h2>
            <p className="stagger-item text-sm font-semibold text-[#6B5344] mt-1">
              {t.roundDoneDesc(loopState.orderedCardIds.length)}
            </p>
            <div className="stagger-item mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => setSessionSeed((s) => s + 1)}
                className="pressable inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#E38B98] hover:bg-[#D87A88] text-white font-bold text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t.repeatRound}</span>
              </button>
              <button
                onClick={onBackHome}
                className="pressable px-5 py-2.5 rounded-full bg-[#F3E9DC] hover:bg-[#E6D7C8] text-[#49352D] font-bold text-sm cursor-pointer"
              >
                {t.backOverview}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Active Flashcard Stage */}
            <div className="mt-3 relative flex items-center justify-center gap-2 sm:gap-4">
              <button
                onClick={
                  cardHistory.length > 0 ? handleGoPreviousOrRequeue : onBackHome
                }
                aria-label={cardHistory.length > 0 ? t.swipeBack : 'Back'}
                title={cardHistory.length > 0 ? t.swipeBack : t.backOverview}
                className="pressable-sm hidden sm:flex w-10 h-10 rounded-full bg-[#FFFDF9] border border-[#E6D7C8] items-center justify-center text-[#6B5344] hover:text-[#49352D] hover:bg-[#F5E9DC] shrink-0 cursor-pointer shadow-2xs"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <div className="w-full max-w-xl">
                {(() => {
                  const modeMeta = getModeMeta(effectiveMode);
                  const ModeIcon = modeMeta.icon;
                  const cardSurfaceClass =
                    effectiveMode === 'writing'
                      ? 'bg-[#F3F6EC] border-[#C9D6B8]'
                      : effectiveMode === 'listening'
                      ? 'bg-[#FCF5F9] border-[#E8C9DA]'
                      : isRevealed
                      ? 'bg-[#F4F7EE] border-[#CEDBC0]'
                      : 'bg-[#FFFDF9] border-[#E8D5C8]';

                  const isDivergent =
                    currentCard.cantoneseBridge === 'non_cognate' ||
                    currentCard.cantoneseBridge === 'false_friend';
                  const isChineseFront = activeDirection !== 'en-to-zh';
                  const primaryMeaning = currentCard.english || currentCard.german;
                  const secondaryGerman =
                    currentCard.english &&
                    currentCard.german &&
                    currentCard.german !== currentCard.english
                      ? currentCard.german
                      : null;
                  const bridgeNoteText =
                    (settings.uiLanguage === 'de' && currentCard.bridgeNoteDe) ||
                    currentCard.bridgeNote;

                  const hasExampleDetail = Boolean(currentCard.exampleSentence);
                  const hasNotesDetail = Boolean(bridgeNoteText);
                  const hasGermanDetail = Boolean(secondaryGerman);
                  const hasAnyDetail = hasExampleDetail || hasNotesDetail || hasGermanDetail;

                  const availableDetailLabels = [
                    hasExampleDetail ? t.exampleLabel : null,
                    hasNotesDetail ? t.notesChip : null,
                    hasGermanDetail ? t.showGermanBtn : null,
                  ].filter(Boolean) as string[];

                  const advanceCardDisclosure = (modality: 'pointer' | 'keyboard' = 'pointer') => {
                    if (revealStage === 0) {
                      handleRevealAnswer(modality);
                    } else if (revealStage === 1 && hasAnyDetail) {
                      handleRevealDetails(modality);
                    }
                  };

                  const renderStage2Details = () => {
                    if (!hasAnyDetail) return null;

                    return (
                      <div className="w-full max-w-md mx-auto flex flex-col items-center">
                        {/* Stage 1 subtle cue -> invites 2nd tap / swipe up */}
                        {revealStage === 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRevealDetails('pointer');
                            }}
                            className="pressable-sm mt-3.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold text-[#8C7568] hover:text-[#49352D] hover:bg-[#EFE5D8]/60 cursor-pointer"
                          >
                            <ChevronUp className="w-3.5 h-3.5 text-[#A48F82]" />
                            {isDivergent && hasNotesDetail && (
                              <span
                                aria-hidden="true"
                                className="w-1.5 h-1.5 rounded-full bg-[#C9813A] shrink-0"
                              />
                            )}
                            <span>
                              {t.tapForDetails} {availableDetailLabels.join(' · ')}
                            </span>
                          </button>
                        )}

                        {/* Stage 2: All secondary details cleanly laid out on open stationery (zero nested boxes, no awkward scrolling) */}
                        <CollapsibleRow
                          open={revealStage >= 2}
                          instant={isInstantInput}
                          className="w-full"
                        >
                          <div className="mt-2.5 w-full flex flex-col items-center text-center">
                            {hasGermanDetail && secondaryGerman && (
                              <p className="text-xs sm:text-[13px] font-semibold text-[#6B5344]">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-[#9C877B] mr-1.5">
                                  DE
                                </span>
                                {secondaryGerman}
                              </p>
                            )}

                            {hasExampleDetail && currentCard.exampleSentence && (
                              <div
                                className={`w-full ${
                                  hasGermanDetail
                                    ? `mt-2 pt-2 border-t ${modeMeta.hairlineColor}`
                                    : `pt-2 border-t ${modeMeta.hairlineColor}`
                                }`}
                              >
                                <div className="flex items-center justify-center gap-2">
                                  <p className="font-chinese text-[13px] sm:text-sm font-bold text-[#49352D] leading-snug">
                                    {currentCard.exampleSentence.hanzi}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (currentCard.exampleSentence) {
                                        playExampleSentence(currentCard.exampleSentence);
                                      }
                                    }}
                                    aria-label={t.playExampleLabel}
                                    title={t.playExampleLabel}
                                    className="pressable-sm w-7 h-7 rounded-full bg-[#FAD7DC]/80 hover:bg-[#F4B5BE] text-[#49352D] flex items-center justify-center cursor-pointer shrink-0"
                                  >
                                    <Volume2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                {currentCard.exampleSentence.pinyin && (
                                  <p className="text-[11px] font-medium text-[#8C7568] leading-snug mt-0.5">
                                    {currentCard.exampleSentence.pinyin}
                                  </p>
                                )}
                                {currentCard.exampleSentence.english && (
                                  <p className="text-xs font-semibold text-[#5E473B] leading-snug mt-0.5">
                                    {currentCard.exampleSentence.english}
                                  </p>
                                )}
                              </div>
                            )}

                            {hasNotesDetail && bridgeNoteText && (
                              <div
                                className={`w-full ${
                                  hasExampleDetail || hasGermanDetail
                                    ? `mt-2 pt-2 border-t ${modeMeta.hairlineColor}`
                                    : `pt-2 border-t ${modeMeta.hairlineColor}`
                                }`}
                              >
                                <p className="text-[11px] sm:text-xs font-semibold text-[#5E473B] leading-snug inline-flex items-baseline justify-center gap-1.5 flex-wrap">
                                  {isDivergent && (
                                    <span className="inline-flex items-center gap-1 text-[#9A5D24] font-bold">
                                      <span
                                        aria-hidden="true"
                                        className="w-1.5 h-1.5 rounded-full bg-[#C9813A] inline-block"
                                      />
                                      <span>{t.cantoneseDiffShort}</span>
                                    </span>
                                  )}
                                  <span>{bridgeNoteText}</span>
                                </p>
                              </div>
                            )}
                          </div>
                        </CollapsibleRow>
                      </div>
                    );
                  };

                  const hideDragHints = () => {
                    if (dragHintLeftRef.current) {
                      dragHintLeftRef.current.style.opacity = '0';
                      dragHintLeftRef.current.style.transform = 'translate3d(6px, -50%, 0) scale(0.94)';
                    }
                    if (dragHintRightRef.current) {
                      dragHintRightRef.current.style.opacity = '0';
                      dragHintRightRef.current.style.transform = 'translate3d(-6px, -50%, 0) scale(0.94)';
                    }
                  };

                  const resetDragTransform = () => {
                    hideDragHints();
                    const el = cardSurfaceRef.current;
                    if (!el) return;
                    el.style.transition = 'transform 200ms var(--ease-out), opacity 180ms ease';
                    el.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
                    el.style.opacity = '1';
                  };

                  return (
                    <div
                      key={
                        cardTransitionSeq > 0
                          ? `card-${loopState.currentCardId}-${cardTransitionSeq}`
                          : 'initial-card'
                      }
                      data-instant={isInstantInput ? 'true' : undefined}
                      data-direction={handoffDirection}
                      className={cardTransitionSeq > 0 ? 'card-handoff' : ''}
                    >
                      <div
                        ref={cardSurfaceRef}
                        onTouchStart={(e) => {
                          if (touchTrackRef.current !== null || isFlingingRef.current) return;
                          const target = e.target as HTMLElement | null;
                          if (target?.closest('button, input, textarea, select')) return;
                          const touch = e.touches[0];
                          if (!touch) return;
                          touchTrackRef.current = {
                            id: touch.identifier,
                            startY: touch.clientY,
                            startX: touch.clientX,
                            startTime: performance.now(),
                            axis: 'none',
                          };
                        }}
                        onTouchMove={(e) => {
                          const track = touchTrackRef.current;
                          if (!track || isFlingingRef.current) return;
                          const touch = Array.from(e.touches).find(
                            (item) => item.identifier === track.id
                          );
                          if (!touch) return;
                          const dy = touch.clientY - track.startY;
                          const dx = touch.clientX - track.startX;

                          if (track.axis === 'none') {
                            if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) {
                              return;
                            }
                            if (Math.abs(dx) >= Math.abs(dy)) {
                              track.axis = 'x';
                              if (cardSurfaceRef.current) {
                                cardSurfaceRef.current.style.transition = 'none';
                              }
                            } else {
                              // Only yield vertical drag to scroll when Stage 2 actually overflows
                              if (revealStage >= 2) {
                                const scrollPane = (e.target as HTMLElement | null)?.closest(
                                  '[data-card-scroll="true"]'
                                ) as HTMLElement | null;
                                if (
                                  scrollPane &&
                                  scrollPane.scrollHeight > scrollPane.clientHeight + 4
                                ) {
                                  touchTrackRef.current = null;
                                  return;
                                }
                              }
                              track.axis = 'y';
                              if (cardSurfaceRef.current) {
                                cardSurfaceRef.current.style.transition = 'none';
                              }
                            }
                          }

                          const el = cardSurfaceRef.current;
                          if (!el) return;

                          if (track.axis === 'x') {
                            const rotateDeg = Math.max(-2.5, Math.min(2.5, (dx / 150) * 2.5));
                            el.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0) rotate(${rotateDeg.toFixed(2)}deg)`;

                            const progress = Math.min(
                              1,
                              Math.max(0, (Math.abs(dx) - 14) / 71)
                            );
                            if (dx < -14) {
                              if (dragHintLeftRef.current) {
                                dragHintLeftRef.current.style.opacity = String(progress);
                                dragHintLeftRef.current.style.transform = `translate3d(0, -50%, 0) scale(${(0.94 + progress * 0.06).toFixed(3)})`;
                              }
                              if (dragHintRightRef.current) {
                                dragHintRightRef.current.style.opacity = '0';
                              }
                            } else if (dx > 14) {
                              if (dragHintRightRef.current) {
                                dragHintRightRef.current.style.opacity = String(progress);
                                dragHintRightRef.current.style.transform = `translate3d(0, -50%, 0) scale(${(0.94 + progress * 0.06).toFixed(3)})`;
                              }
                              if (dragHintLeftRef.current) {
                                dragHintLeftRef.current.style.opacity = '0';
                              }
                            } else {
                              hideDragHints();
                            }
                            return;
                          }

                          // Vertical swipe-up reveal damped pull
                          const dampedY =
                            dy < 0
                              ? -Math.min(28, Math.pow(Math.abs(dy), 0.72) * 1.45)
                              : Math.min(12, Math.pow(dy, 0.58) * 0.9);
                          el.style.transform = `translate3d(0, ${dampedY.toFixed(1)}px, 0)`;
                        }}
                        onTouchEnd={(e) => {
                          const track = touchTrackRef.current;
                          if (!track) return;
                          const touch = Array.from(e.changedTouches).find(
                            (item) => item.identifier === track.id
                          );
                          if (!touch) return;
                          touchTrackRef.current = null;

                          const dx = touch.clientX - track.startX;
                          const dy = touch.clientY - track.startY;
                          const elapsedMs = Math.max(1, performance.now() - track.startTime);

                          if (track.axis === 'x') {
                            const velocityX = Math.abs(dx) / elapsedMs;
                            const shouldFling =
                              Math.abs(dx) >= 85 || (Math.abs(dx) >= 28 && velocityX > 0.35);

                            if (shouldFling && cardSurfaceRef.current) {
                              hideDragHints();
                              isFlingingRef.current = true;
                              const dir = dx < 0 ? -1 : 1;
                              const el = cardSurfaceRef.current;
                              el.style.transition =
                                'transform 160ms var(--ease-out), opacity 150ms ease';
                              el.style.transform = `translate3d(${dir * 260}px, 0, 0) rotate(${dir * 4}deg)`;
                              el.style.opacity = '0';

                              if (flingTimerRef.current !== null) {
                                window.clearTimeout(flingTimerRef.current);
                              }
                              flingTimerRef.current = window.setTimeout(() => {
                                flingTimerRef.current = null;
                                isFlingingRef.current = false;
                                if (dir < 0) {
                                  handleSkipNext();
                                } else {
                                  handleGoPreviousOrRequeue();
                                }
                              }, 155);
                            } else {
                              resetDragTransform();
                            }
                            return;
                          }

                          resetDragTransform();
                          if (track.axis === 'y') {
                            const velocityY = Math.abs(dy) / elapsedMs;
                            if (dy < -35 || (dy < -14 && velocityY > 0.11)) {
                              advanceCardDisclosure('pointer');
                            }
                          }
                        }}
                        onTouchCancel={() => {
                          touchTrackRef.current = null;
                          resetDragTransform();
                        }}
                        onWheel={(e) => {
                          if (!isRevealed || !hasAnyDetail) return;
                          if (Math.abs(e.deltaY) <= 10) return;
                          const now = performance.now();
                          if (now < wheelCooldownRef.current) return;

                          const scrollEl = cardSurfaceRef.current?.querySelector(
                            '[data-card-scroll="true"]'
                          ) as HTMLElement | null;

                          if (e.deltaY > 10 && revealStage === 1) {
                            wheelCooldownRef.current = now + 260;
                            handleRevealDetails('pointer');
                          } else if (
                            e.deltaY < -10 &&
                            revealStage >= 2 &&
                            (!scrollEl || scrollEl.scrollTop <= 2)
                          ) {
                            wheelCooldownRef.current = now + 260;
                            setLastInputMode('pointer');
                            setRevealStage(1);
                          }
                        }}
                        className={`card-tap-clean relative overflow-hidden touch-pan-y rounded-3xl border-2 p-4 sm:p-6 h-[416px] sm:h-[460px] flex flex-col transition-[background-color,border-color] duration-200 ease-out shadow-xs ${cardSurfaceClass}`}
                      >
                        {/* Directional Drag Edge Hints (pure DOM opacity/transform updates) */}
                        <div
                          ref={dragHintRightRef}
                          aria-hidden="true"
                          style={{
                            opacity: 0,
                            transform: 'translate3d(-6px, -50%, 0) scale(0.94)',
                          }}
                          className="pointer-events-none absolute left-3 top-1/2 z-30 px-2.5 py-1 rounded-full bg-[#E3ECD6]/95 border border-[#A9B99A] text-[11px] font-bold text-[#3F5232] shadow-xs transition-[opacity,transform] duration-100 ease-out"
                        >
                          {cardHistory.length > 0 ? t.swipeBack : t.swipeRequeue}
                        </div>
                        <div
                          ref={dragHintLeftRef}
                          aria-hidden="true"
                          style={{
                            opacity: 0,
                            transform: 'translate3d(6px, -50%, 0) scale(0.94)',
                          }}
                          className="pointer-events-none absolute right-3 top-1/2 z-30 px-2.5 py-1 rounded-full bg-[#FAD7DC]/95 border border-[#E598A4] text-[11px] font-bold text-[#49352D] shadow-xs transition-[opacity,transform] duration-100 ease-out"
                        >
                          {t.swipeSkip}
                        </div>

                        {/* Quiet Stationery Top Strip (edge-to-edge, zero badge clutter) */}
                        <div className="relative z-10 shrink-0 flex items-center justify-between gap-2 flex-nowrap">
                          <div className="flex items-center gap-1.5 min-w-0 flex-nowrap text-[11px] sm:text-xs font-bold text-[#8C7568]">
                            <ModeIcon className={`w-3.5 h-3.5 shrink-0 ${modeMeta.iconColor}`} />
                            <span className="whitespace-nowrap">{modeMeta.label}</span>
                            {isDivergent && (
                              <>
                                <span aria-hidden="true" className="text-[#C7B4A5]">
                                  ·
                                </span>
                                <span className="inline-flex items-center gap-1 text-[#9A5D24] whitespace-nowrap shrink-0">
                                  <span
                                    aria-hidden="true"
                                    className="w-1.5 h-1.5 rounded-full bg-[#C9813A]"
                                  />
                                  <span>{t.cantoneseDiffShort}</span>
                                </span>
                              </>
                            )}
                          </div>

                          {(effectiveMode === 'vocab' || effectiveMode === 'writing') && (
                            <button
                              type="button"
                              onClick={() => {
                                setLastInputMode('pointer');
                                onTogglePinyin();
                              }}
                              className={`pressable-sm min-h-[34px] -my-1 px-2.5 rounded-lg text-[11px] sm:text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                                settings.showPinyin
                                  ? 'text-[#6B5344] hover:bg-[#EFE5D8]/65 hover:text-[#49352D]'
                                  : 'text-[#9C877B] hover:bg-[#EFE5D8]/65 hover:text-[#6B5344]'
                              }`}
                              title={t.pinyinLabel}
                            >
                              {t.pinyinLabel}: {settings.showPinyin ? t.on : t.off}
                            </button>
                          )}
                        </div>

                        {/* MODE 1: VOCABULARY — Centered front -> 40% compact top prompt + 60% meaning & details */}
                        {effectiveMode === 'vocab' && (
                          <div
                            className="relative z-10 flex-1 min-h-0 flex flex-col cursor-pointer select-none"
                            onClick={(e) => {
                              if ((e.target as HTMLElement).closest('button')) return;
                              advanceCardDisclosure('pointer');
                            }}
                          >
                            {/* Prompt zone: 100% centered before reveal -> compact top anchor on reveal */}
                            <div
                              data-revealed={isRevealed ? 'true' : undefined}
                              data-instant={isInstantInput ? 'true' : undefined}
                              className={`prompt-stage min-h-0 flex flex-col items-center justify-center text-center ${
                                !isRevealed
                                  ? 'flex-1 pt-2 pb-6'
                                  : revealStage >= 2
                                  ? 'shrink-0 pt-0.5 pb-1.5'
                                  : 'basis-[38%] shrink-0 pt-1 pb-2'
                              }`}
                            >
                              {isChineseFront ? (
                                <>
                                  <p
                                    data-compact={
                                      !isRevealed
                                        ? undefined
                                        : revealStage >= 2
                                        ? 'stage2'
                                        : 'true'
                                    }
                                    data-instant={isInstantInput ? 'true' : undefined}
                                    className="prompt-hanzi font-chinese text-5xl sm:text-6xl font-bold text-[#49352D] tracking-wide leading-none"
                                  >
                                    {currentCard.hanzi}
                                  </p>
                                  {currentCard.traditional &&
                                    currentCard.traditional !== currentCard.hanzi && (
                                      <p
                                        className={`text-[11px] sm:text-xs font-medium text-[#968074] ${
                                          isRevealed ? 'mt-0.5' : 'mt-2'
                                        }`}
                                      >
                                        {t.traditionalLabel}{' '}
                                        <span className="font-chinese">
                                          {currentCard.traditional}
                                        </span>
                                      </p>
                                    )}
                                  <div
                                    className={`flex items-center justify-center gap-2 flex-wrap ${
                                      isRevealed ? 'mt-1.5 min-h-[34px]' : 'mt-4 min-h-[40px]'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        playCurrentMandarin();
                                      }}
                                      aria-label="Play pronunciation"
                                      className={`pressable-sm rounded-full flex items-center justify-center cursor-pointer ${
                                        isRevealed ? 'w-8 h-8' : 'w-10 h-10'
                                      } ${
                                        isSpeaking
                                          ? 'bg-[#E98F9C] text-white scale-105'
                                          : 'bg-[#FAD7DC]/80 text-[#49352D] hover:bg-[#F4B5BE]'
                                      }`}
                                    >
                                      {isLoadingAudio ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                      ) : (
                                        <Volume2 className={isRevealed ? 'w-4 h-4' : 'w-5 h-5'} />
                                      )}
                                    </button>
                                    {settings.showPinyin && (
                                      <span
                                        className={`font-bold text-[#6B5344] ${
                                          isRevealed
                                            ? 'text-base sm:text-lg'
                                            : 'text-lg sm:text-xl'
                                        }`}
                                      >
                                        {currentCard.pinyin}
                                      </span>
                                    )}
                                  </div>
                                  {currentCard.cantoneseJyutping && (
                                    <CollapsibleRow
                                      open={settings.showPinyin}
                                      instant={isInstantInput}
                                    >
                                      <p
                                        className={`text-[11px] sm:text-xs font-medium text-[#968074] ${
                                          isRevealed ? 'pt-0.5' : 'pt-1.5'
                                        }`}
                                      >
                                        {t.cantoneseInlineLabel}{' '}
                                        <span aria-hidden="true">·</span>{' '}
                                        <span className="font-semibold text-[#6B5344]">
                                          {currentCard.cantoneseJyutping}
                                        </span>
                                      </p>
                                    </CollapsibleRow>
                                  )}
                                </>
                              ) : (
                                <>
                                  <p
                                    className={`font-bold text-[#49352D] leading-snug px-2 ${
                                      isRevealed
                                        ? 'text-lg sm:text-xl'
                                        : 'text-2xl sm:text-3xl'
                                    }`}
                                  >
                                    {primaryMeaning}
                                  </p>
                                  {(currentCard.level || currentCard.grammar) && (
                                    <p className="text-xs font-medium text-[#8C7568] mt-1">
                                      {currentCard.level}
                                      {currentCard.grammar ? ` · ${currentCard.grammar}` : ''}
                                    </p>
                                  )}
                                </>
                              )}

                              {!isRevealed && (
                                <p className="mt-6 text-xs font-medium text-[#9C877B]">
                                  {isChineseFront ? t.tapToRevealEn : t.tapToRevealZh}
                                </p>
                              )}
                            </div>

                            {/* Lower answer stage: unfolds cleanly on GPU after 1st tap */}
                            {isRevealed && (
                              <div
                                data-revealed="true"
                                data-instant={isInstantInput ? 'true' : undefined}
                                className="answer-stage flex-1 min-h-0 flex flex-col items-center overflow-hidden"
                              >
                                <div
                                  aria-hidden="true"
                                  className={`shrink-0 w-full max-w-sm mx-auto border-t ${modeMeta.hairlineColor}`}
                                />
                                <div
                                  data-card-scroll="true"
                                  className="flex-1 min-h-0 w-full overflow-y-auto no-scrollbar flex flex-col items-center px-1 pt-2.5 pb-1"
                                >
                                  <div
                                    data-instant={isInstantInput ? 'true' : undefined}
                                    className="card-reveal-enter my-auto w-full flex flex-col items-center text-center"
                                  >
                                      {isChineseFront ? (
                                        <>
                                          <p
                                            className={`font-bold text-[#49352D] leading-snug px-2 ${
                                              revealStage >= 2
                                                ? 'text-lg sm:text-xl'
                                                : 'text-2xl sm:text-[26px]'
                                            }`}
                                          >
                                            {primaryMeaning}
                                          </p>
                                          {(currentCard.level || currentCard.grammar) && (
                                            <p className="mt-0.5 text-[11px] sm:text-xs font-medium text-[#8C7568]">
                                              {currentCard.level}
                                              {currentCard.grammar
                                                ? ` · ${currentCard.grammar}`
                                                : ''}
                                            </p>
                                          )}
                                        </>
                                      ) : (
                                        <>
                                          <p
                                            className={`font-chinese font-bold text-[#49352D] leading-tight ${
                                              revealStage >= 2
                                                ? 'text-3xl sm:text-4xl'
                                                : 'text-4xl sm:text-5xl'
                                            }`}
                                          >
                                            {currentCard.hanzi}
                                          </p>
                                          {currentCard.traditional &&
                                            currentCard.traditional !== currentCard.hanzi && (
                                              <p className="mt-0.5 text-[11px] font-medium text-[#968074]">
                                                {t.traditionalLabel}{' '}
                                                <span className="font-chinese">
                                                  {currentCard.traditional}
                                                </span>
                                              </p>
                                            )}
                                          <div className="mt-1.5 flex items-center justify-center gap-2">
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                playCurrentMandarin();
                                              }}
                                              aria-label="Play pronunciation"
                                              className={`pressable-sm w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                                                isSpeaking
                                                  ? 'bg-[#E98F9C] text-white scale-105'
                                                  : 'bg-[#FAD7DC]/80 text-[#49352D] hover:bg-[#F4B5BE]'
                                              }`}
                                            >
                                              {isLoadingAudio ? (
                                                <Loader2 className="w-4 h-4 animate-spin" />
                                              ) : (
                                                <Volume2 className="w-4 h-4" />
                                              )}
                                            </button>
                                            <span className="text-base sm:text-lg font-bold text-[#6B5344]">
                                              {currentCard.pinyin}
                                            </span>
                                          </div>
                                          {currentCard.cantoneseJyutping && (
                                            <p className="mt-0.5 text-[11px] font-medium text-[#968074]">
                                              {t.cantoneseInlineLabel}{' '}
                                              <span aria-hidden="true">·</span>{' '}
                                              <span className="font-semibold text-[#6B5344]">
                                                {currentCard.cantoneseJyutping}
                                              </span>
                                            </p>
                                          )}
                                        </>
                                      )}

                                      {renderStage2Details()}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                        {/* MODE 2: WRITING PRACTICE — Open stationery prompt & 40/60 staged reveal */}
                        {effectiveMode === 'writing' && (
                          <div className="relative z-10 flex-1 min-h-0 flex flex-col text-center">
                            {!isRevealed ? (
                              <div className="flex-1 min-h-0 flex flex-col items-center justify-center py-2">
                                <form
                                  onSubmit={handleCheckWriting}
                                  className="my-auto w-full max-w-sm mx-auto flex flex-col items-center pb-3"
                                >
                                  <p className="text-2xl sm:text-3xl font-bold text-[#49352D] leading-snug">
                                    {primaryMeaning}
                                  </p>
                                  <p className="text-xs font-medium text-[#8C7568] mt-1.5">
                                    {currentCard.level || 'HSK 1'} · {currentCard.grammar || 'Word'}
                                    {settings.showPinyin ? ` · ${currentCard.pinyin}` : ''}
                                  </p>
                                  {secondaryGerman && (
                                    <div className="mt-1.5 w-full flex flex-col items-center">
                                      {!showFrontGermanHint && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setLastInputMode('pointer');
                                            setShowFrontGermanHint(true);
                                          }}
                                          className="text-[11px] font-semibold text-[#8C7568] hover:text-[#49352D] cursor-pointer py-0.5"
                                        >
                                          {t.germanHintBtn}
                                        </button>
                                      )}
                                      <CollapsibleRow
                                        open={showFrontGermanHint}
                                        instant={isInstantInput}
                                      >
                                        <p className="text-xs font-semibold text-[#6B5344] pt-0.5">
                                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#9C877B] mr-1">
                                            DE
                                          </span>
                                          {secondaryGerman}
                                        </p>
                                      </CollapsibleRow>
                                    </div>
                                  )}

                                  <div className="mt-5 w-full relative">
                                    <input
                                      ref={writingInputRef}
                                      type="text"
                                      lang="zh-CN"
                                      value={writingInput}
                                      onChange={(e) => setWritingInput(e.target.value)}
                                      placeholder={t.writingPlaceholder}
                                      autoComplete="off"
                                      autoCorrect="off"
                                      autoCapitalize="off"
                                      spellCheck={false}
                                      className="w-full h-12 px-4 pr-16 rounded-2xl bg-[#FFFDF9]/90 border border-[#C5D4B3] focus:border-[#8FA47D] focus:outline-none font-chinese text-xl font-bold text-[#49352D] placeholder:font-sans placeholder:text-sm placeholder:font-medium placeholder:text-[#A39286] text-center select-text"
                                    />

                                    <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                      {writingInput && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setWritingInput('');
                                            writingInputRef.current?.focus();
                                          }}
                                          aria-label="Clear"
                                          className="w-7 h-7 rounded-full hover:bg-[#F2E9DF] flex items-center justify-center text-[#6B5344] cursor-pointer"
                                        >
                                          <X className="w-4 h-4" />
                                        </button>
                                      )}
                                      <Keyboard className="w-4 h-4 text-[#9C877B]" aria-hidden="true" />
                                    </div>
                                  </div>

                                  <button
                                    type="submit"
                                    className="pressable mt-4 min-h-[42px] inline-flex items-center justify-center gap-2 px-7 py-2 rounded-full bg-[#8FA47D] hover:bg-[#7F946D] text-white font-bold text-sm shadow-2xs cursor-pointer"
                                  >
                                    <Check className="w-4 h-4 stroke-[2.6]" />
                                    <span>{t.checkBtn}</span>
                                  </button>
                                </form>
                              </div>
                            ) : (
                              <div
                                data-instant={isInstantInput ? 'true' : undefined}
                                onClick={(e) => {
                                  if ((e.target as HTMLElement).closest('button')) return;
                                  advanceCardDisclosure('pointer');
                                }}
                                className="card-reveal-enter flex-1 min-h-0 flex flex-col cursor-pointer select-none"
                              >
                                {/* Top compact answer prompt */}
                                <div
                                  className={`min-h-0 flex flex-col items-center justify-center text-center ${
                                    revealStage >= 2
                                      ? 'shrink-0 pt-0.5 pb-1.5'
                                      : 'basis-[40%] shrink-0 pt-1 pb-2'
                                  }`}
                                >
                                  <p className="text-xs font-semibold text-[#8C7568]">
                                    {primaryMeaning}
                                  </p>
                                  <p className="mt-1 font-chinese text-4xl sm:text-5xl font-bold text-[#49352D] tracking-wide leading-none">
                                    {currentCard.hanzi}
                                  </p>
                                  {currentCard.traditional &&
                                    currentCard.traditional !== currentCard.hanzi && (
                                      <p className="mt-0.5 text-[11px] font-medium text-[#968074]">
                                        {t.traditionalLabel}{' '}
                                        <span className="font-chinese">
                                          {currentCard.traditional}
                                        </span>
                                      </p>
                                    )}
                                  <div className="mt-2 flex items-center justify-center gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        playCurrentMandarin();
                                      }}
                                      aria-label="Mandarin audio"
                                      className={`pressable-sm w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                                        isSpeaking
                                          ? 'bg-[#8FA47D] text-white scale-105'
                                          : 'bg-[#DCE5D0] text-[#49352D] hover:bg-[#C9D6B8]'
                                      }`}
                                    >
                                      {isLoadingAudio ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                      ) : (
                                        <Volume2 className="w-4 h-4" />
                                      )}
                                    </button>
                                    <span className="text-base sm:text-lg font-bold text-[#6B5344]">
                                      {currentCard.pinyin}
                                    </span>
                                  </div>
                                  {currentCard.cantoneseJyutping && (
                                    <p className="mt-0.5 text-[11px] font-medium text-[#968074]">
                                      {t.cantoneseInlineLabel}{' '}
                                      <span aria-hidden="true">·</span>{' '}
                                      <span className="font-semibold text-[#6B5344]">
                                        {currentCard.cantoneseJyutping}
                                      </span>
                                    </p>
                                  )}
                                </div>

                                <div
                                  aria-hidden="true"
                                  className={`shrink-0 w-full max-w-sm mx-auto border-t ${modeMeta.hairlineColor}`}
                                />

                                {/* Bottom comparison + Stage 2 details */}
                                <div
                                  data-card-scroll="true"
                                  className="flex-1 min-h-0 w-full overflow-y-auto no-scrollbar flex flex-col items-center px-1 pt-2.5 pb-1"
                                >
                                  <div className="my-auto w-full flex flex-col items-center">
                                    {writingSubmitted && writingInput.trim().length > 0 ? (
                                      normalizeHanziForCheck(writingInput) ===
                                      normalizeHanziForCheck(currentCard.hanzi) ? (
                                        <div className="inline-flex items-center justify-center gap-1.5 text-sm font-bold text-[#4F6B3D]">
                                          <Check className="w-4 h-4 stroke-[2.6] shrink-0" />
                                          <span>
                                            {t.perfectWritten}{' '}
                                            <span className="font-chinese text-base">
                                              {writingInput.trim()}
                                            </span>
                                          </span>
                                        </div>
                                      ) : (
                                        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs sm:text-sm font-semibold text-[#6B5344]">
                                          <span>
                                            {t.yourInput}{' '}
                                            <strong className="font-chinese text-base text-[#C86D7A]">
                                              {writingInput.trim()}
                                            </strong>
                                          </span>
                                          <span aria-hidden="true" className="text-[#B8A598]">
                                            →
                                          </span>
                                          <span>
                                            {t.correctAnswer}{' '}
                                            <strong className="font-chinese text-base text-[#4F6B3D]">
                                              {currentCard.hanzi}
                                            </strong>
                                          </span>
                                        </div>
                                      )
                                    ) : (
                                      <p className="text-xs font-medium text-[#8C7568]">
                                        {t.compareHint}
                                      </p>
                                    )}

                                    {renderStage2Details()}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* MODE 3: LISTENING PRACTICE — Centered audio front -> 40/60 staged reveal */}
                        {effectiveMode === 'listening' && (
                          <div
                            className="relative z-10 flex-1 min-h-0 flex flex-col text-center cursor-pointer select-none"
                            onClick={(e) => {
                              if ((e.target as HTMLElement).closest('button')) return;
                              advanceCardDisclosure('pointer');
                            }}
                          >
                            {!isRevealed ? (
                              <div className="my-auto flex flex-col items-center justify-center py-2 pb-4">
                                <div className="flex items-center justify-center gap-4 sm:gap-6">
                                  <div className="flex items-center gap-1 h-12" aria-hidden="true">
                                    {[14, 26, 36, 22, 30, 16].map((h, i) => (
                                      <span
                                        key={`l-${i}`}
                                        style={{ height: `${h}px`, animationDelay: `${i * 0.1}s` }}
                                        className={`w-1.5 rounded-full bg-[#DFB4C8] transition-transform ${
                                          isSpeaking ? 'animate-wave-bar' : ''
                                        }`}
                                      />
                                    ))}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      playCurrentMandarin();
                                    }}
                                    aria-label="Mandarin Satz anhören"
                                    className={`pressable-sm w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#F4B5BE] hover:bg-[#E98F9C] text-[#49352D] flex items-center justify-center shadow-sm border-4 border-[#FCE6EA] cursor-pointer ${
                                      isSpeaking ? 'ring-4 ring-[#F4B5BE]/40 scale-105' : ''
                                    }`}
                                  >
                                    {isLoadingAudio ? (
                                      <Loader2 className="w-8 h-8 animate-spin text-[#C86D7A]" />
                                    ) : (
                                      <Play className="w-9 h-9 sm:w-10 sm:h-10 fill-[#C86D7A] text-[#C86D7A] ml-1" />
                                    )}
                                  </button>

                                  <div className="flex items-center gap-1 h-12" aria-hidden="true">
                                    {[16, 30, 22, 36, 26, 14].map((h, i) => (
                                      <span
                                        key={`r-${i}`}
                                        style={{ height: `${h}px`, animationDelay: `${i * 0.12}s` }}
                                        className={`w-1.5 rounded-full bg-[#DFB4C8] transition-transform ${
                                          isSpeaking ? 'animate-wave-bar' : ''
                                        }`}
                                      />
                                    ))}
                                  </div>
                                </div>

                                {currentCard.audioSlowUrl && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      playCurrentMandarin(true);
                                    }}
                                    className="pressable mt-4 px-3.5 py-1.5 rounded-full bg-[#FFFDF9]/90 border border-[#E6D7C8] text-xs font-bold text-[#6B5344] hover:text-[#49352D] cursor-pointer"
                                  >
                                    {t.playSlowBtn}
                                  </button>
                                )}

                                <p className="mt-5 text-xs font-medium text-[#9C877B]">
                                  {t.tapToRevealListen}
                                </p>
                              </div>
                            ) : (
                              <div
                                data-instant={isInstantInput ? 'true' : undefined}
                                className="card-reveal-enter flex-1 min-h-0 flex flex-col"
                              >
                                {/* Top Mandarin transcript */}
                                <div
                                  className={`min-h-0 flex flex-col items-center justify-center text-center ${
                                    revealStage >= 2
                                      ? 'shrink-0 pt-0.5 pb-1.5'
                                      : 'basis-[40%] shrink-0 pt-1 pb-2'
                                  }`}
                                >
                                  <p className="font-chinese text-2xl sm:text-3xl font-bold text-[#49352D] leading-snug">
                                    {currentCard.hanzi}
                                  </p>
                                  {currentCard.traditional &&
                                    currentCard.traditional !== currentCard.hanzi && (
                                      <p className="mt-0.5 text-[11px] font-medium text-[#968074]">
                                        {t.traditionalLabel}{' '}
                                        <span className="font-chinese">
                                          {currentCard.traditional}
                                        </span>
                                      </p>
                                    )}
                                  <div className="mt-2 flex items-center justify-center gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        playCurrentMandarin();
                                      }}
                                      aria-label="Mandarin Satz erneut anhören"
                                      className={`pressable-sm w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                                        isSpeaking
                                          ? 'bg-[#E98F9C] text-white scale-105'
                                          : 'bg-[#FAD7DC]/85 text-[#49352D] hover:bg-[#F4B5BE]'
                                      }`}
                                    >
                                      {isLoadingAudio ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                      ) : (
                                        <Volume2 className="w-4 h-4" />
                                      )}
                                    </button>
                                    <span className="text-sm sm:text-base font-bold text-[#6B5344]">
                                      {currentCard.pinyin}
                                    </span>
                                  </div>
                                  {currentCard.cantoneseJyutping && (
                                    <p className="mt-0.5 text-[11px] font-medium text-[#968074]">
                                      {t.cantoneseInlineLabel}{' '}
                                      <span aria-hidden="true">·</span>{' '}
                                      <span className="font-semibold text-[#6B5344]">
                                        {currentCard.cantoneseJyutping}
                                      </span>
                                    </p>
                                  )}
                                </div>

                                <div
                                  aria-hidden="true"
                                  className={`shrink-0 w-full max-w-sm mx-auto border-t ${modeMeta.hairlineColor}`}
                                />

                                {/* Bottom meaning + Stage 2 details */}
                                <div
                                  data-card-scroll="true"
                                  className="flex-1 min-h-0 w-full overflow-y-auto no-scrollbar flex flex-col items-center px-1 pt-2.5 pb-1"
                                >
                                  <div className="my-auto w-full flex flex-col items-center text-center">
                                    <p
                                      className={`font-bold text-[#49352D] leading-snug px-2 ${
                                        revealStage >= 2
                                          ? 'text-base sm:text-lg'
                                          : 'text-lg sm:text-xl'
                                      }`}
                                    >
                                      {primaryMeaning}
                                    </p>
                                    {(currentCard.level || currentCard.grammar) && (
                                      <p className="mt-0.5 text-[11px] sm:text-xs font-medium text-[#8C7568]">
                                        {currentCard.level}
                                        {currentCard.grammar
                                          ? ` · ${currentCard.grammar}`
                                          : ''}
                                      </p>
                                    )}

                                    {renderStage2Details()}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Tiny Pre-Reveal Corner Mascot Stamp (hidden after reveal, zero footer height reserved) */}
                        <div
                          aria-hidden="true"
                          data-hidden={isRevealed ? 'true' : undefined}
                          data-instant={isInstantInput ? 'true' : undefined}
                          className="mascot-stamp pointer-events-none absolute bottom-3 right-3.5 z-10"
                        >
                          <AnimatedMascotScene
                            mascot={getCornerMascot(currentCard, effectiveMode)}
                            className="w-11 h-10 sm:w-14 sm:h-12"
                            showAccents={false}
                            isAudioPlaying={effectiveMode === 'listening' && isSpeaking}
                            idleMotion={effectiveMode === 'listening' ? 'float' : 'breathe'}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <button
                onClick={handleSkipNext}
                aria-label="Skip for now"
                title="Skip for now"
                className="pressable-sm hidden sm:flex w-10 h-10 rounded-full bg-[#FFFDF9] border border-[#E6D7C8] items-center justify-center text-[#6B5344] hover:text-[#49352D] hover:bg-[#F5E9DC] shrink-0 cursor-pointer shadow-2xs"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* Primary Action Area directly underneath the card — fixed height prevents thumb jump */}
            <div className="mt-3.5 min-h-[54px] flex items-center justify-center max-w-xl mx-auto">
              {!isRevealed ? (
                <div
                  key="action-reveal"
                  data-instant={isInstantInput ? 'true' : undefined}
                  className="action-slot-enter flex items-center justify-center"
                >
                  {effectiveMode !== 'vocab' ? (
                    <button
                      onClick={() => handleRevealAnswer('pointer')}
                      className="pressable min-h-[48px] inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-full bg-[#FAD7DC] hover:bg-[#F4B5BE] border border-[#E98F9C]/50 text-[#49352D] font-bold text-sm shadow-2xs cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="w-4 h-4 text-[#C86D7A]" />
                      <span>{t.showAnswer}</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => handleRevealAnswer('pointer')}
                      className="pressable min-h-[48px] inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-full bg-[#FFFDF9] hover:bg-[#FCECEF] border border-[#E6D7C8] text-[#6B5344] hover:text-[#49352D] font-bold text-xs sm:text-sm cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#C86D7A]" />
                      <span>{t.tapOrReveal}</span>
                    </button>
                  )}
                </div>
              ) : (
                <div
                  key="action-ratings"
                  data-instant={isInstantInput ? 'true' : undefined}
                  className="action-slot-enter w-full grid grid-cols-5 gap-2 sm:gap-2.5"
                >
                  {t.ratings.map((btn) => (
                    <button
                      key={btn.key}
                      onClick={() => handleRateAndAdvance(btn.key, 'pointer')}
                      aria-label={`${btn.label} (${btn.sub})`}
                      title={`${btn.label} · ${btn.sub}`}
                      className={`pressable-sm min-h-[48px] sm:min-h-[52px] flex items-center justify-center rounded-2xl border text-base sm:text-lg font-extrabold tabular-nums cursor-pointer shadow-2xs ${CONFIDENCE_STYLE_MAP[btn.key]}`}
                    >
                      {btn.key}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
