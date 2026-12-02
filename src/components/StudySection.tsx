import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Shuffle,
  Settings,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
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
import {
  SakuraBranchCorner,
  SmallSakuraFlower,
} from './KawaiiIllustrations';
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
}

interface StudyQueueItem {
  itemId: string;
  card: Flashcard;
  mode: StudyMode;
}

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
}) => {
  const t = getUiStrings(settings.uiLanguage ?? 'en').study;
  const activeDirection = normalizeStudyDirection(settings.defaultDirection);
  const [activeModeFilter, setActiveModeFilter] = useState<SessionModeFilter>(initialModeFilter);
  const [isRevealed, setIsRevealed] = useState(false);
  const [showGerman, setShowGerman] = useState(false);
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
    setIsRevealed(false);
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
    setIsRevealed(false);
    setShowGerman(false);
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

  const renderExampleSentenceBox = (
    ex: Flashcard['exampleSentence']
  ) => {
    if (!ex) return null;
    return (
      <div className="w-full px-3.5 py-2.5 rounded-2xl bg-[#FFFDF9]/90 border border-[#E6D7C8] text-left">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C7568]">
            {t.exampleLabel}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              playExampleSentence(ex);
            }}
            aria-label={t.playExampleLabel}
            title={t.playExampleLabel}
            className="pressable-sm w-6 h-6 rounded-full bg-[#FAD7DC]/75 hover:bg-[#F4B5BE] text-[#49352D] flex items-center justify-center cursor-pointer shrink-0"
          >
            <Volume2 className="w-3.5 h-3.5" />
          </button>
        </div>
        <p className="font-chinese text-sm sm:text-base font-bold text-[#49352D] leading-snug">
          {ex.hanzi}
        </p>
        {ex.pinyin && (
          <p className="text-[11px] sm:text-xs font-semibold text-[#8C7568] mt-0.5 leading-snug">
            {ex.pinyin}
          </p>
        )}
        {ex.english && (
          <p className="text-xs font-semibold text-[#6B5344] mt-0.5 leading-snug">
            {ex.english}
          </p>
        )}
      </div>
    );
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
    setIsRevealed(true);
    playCurrentMandarin();
  };

  const handleRevealAnswer = (modality: 'pointer' | 'keyboard' = 'pointer') => {
    setLastInputMode(modality);
    setIsRevealed(true);
    if (currentCard && effectiveMode === 'listening') {
      playCurrentMandarin();
    }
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

  // Keyboard shortcuts (Space/Enter to reveal, 1-5 to rate) — always 0ms instant
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (!currentCard || loopState.phase === 'done') return;

      if (!isRevealed && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault();
        handleRevealAnswer('keyboard');
      } else if (isRevealed && ['1', '2', '3', '4', '5'].includes(e.key)) {
        e.preventDefault();
        handleRateAndAdvance(e.key as RatingKey, 'keyboard');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCard, isRevealed, loopState.phase, settings.defaultDirection]);

  const renderCardIllustration = (card: Flashcard) => {
    const mascot =
      card.cantoneseBridge === 'non_cognate' || card.cantoneseBridge === 'false_friend'
        ? 'sweetheartKitty'
        : 'readerKitty';
    return (
      <AnimatedMascotScene
        mascot={mascot}
        className="w-18 h-16 sm:w-24 sm:h-20"
        showAccents={isRevealed}
        idleMotion="breathe"
      />
    );
  };

  const getModeMeta = (mode: StudyMode) => {
    switch (mode) {
      case 'vocab':
        return {
          label: t.badgeVocab,
          badgeBg: 'bg-[#FAD7DC] border-[#F0BFC7] text-[#49352D]',
          icon: BookOpen,
        };
      case 'writing':
        return {
          label: t.badgeWriting,
          badgeBg: 'bg-[#E3ECD6] border-[#C5D4B3] text-[#49352D]',
          icon: Pencil,
        };
      case 'listening':
        return {
          label: t.badgeListening,
          badgeBg: 'bg-[#F6DCE8] border-[#E8C2D5] text-[#49352D]',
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

                  const advanceCardDisclosure = (modality: 'pointer' | 'keyboard' = 'pointer') => {
                    if (!isRevealed) {
                      handleRevealAnswer(modality);
                    } else if (!showGerman && secondaryGerman) {
                      setLastInputMode(modality);
                      setShowGerman(true);
                    }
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
                              // Allow native vertical scroll inside revealed card content if scrollable
                              const scrollPane = (e.target as HTMLElement | null)?.closest(
                                '[data-card-scroll="true"]'
                              ) as HTMLElement | null;
                              if (
                                scrollPane &&
                                scrollPane.scrollHeight > scrollPane.clientHeight + 2
                              ) {
                                touchTrackRef.current = null;
                                return;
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
                        className={`relative overflow-hidden touch-pan-y rounded-3xl border-2 p-4 sm:p-6 h-[380px] sm:h-[432px] flex flex-col transition-[background-color,border-color] duration-200 ease-out shadow-xs ${cardSurfaceClass}`}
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

                        <div className="pointer-events-none absolute top-2 right-2.5 opacity-90">
                          <SakuraBranchCorner className="w-7 h-5 sm:w-8 sm:h-6" />
                        </div>

                        <div className="pointer-events-none absolute bottom-2.5 left-2.5 opacity-80">
                          <SmallSakuraFlower className="w-5 h-5 sm:w-6 sm:h-6" />
                        </div>

                        {/* Single-Row In-Card Top Bar */}
                        <div className="relative z-10 shrink-0 flex items-center justify-between gap-1.5 flex-nowrap mr-7">
                          <div className="flex items-center gap-1.5 min-w-0 flex-nowrap">
                            <div
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 ${modeMeta.badgeBg}`}
                            >
                              <ModeIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>{modeMeta.label}</span>
                            </div>

                            {isDivergent && (
                              <span className="px-2 py-1 rounded-full bg-[#FBE7D3] border border-[#E5BE96] text-[10px] sm:text-[11px] font-bold text-[#6B421C] whitespace-nowrap shrink-0">
                                {t.cantoneseDiffShort}
                              </span>
                            )}
                          </div>

                          {effectiveMode === 'vocab' && (
                            <button
                              onClick={() => {
                                setLastInputMode('pointer');
                                onTogglePinyin();
                              }}
                              className="pressable-sm text-[11px] sm:text-xs font-bold px-2.5 py-1 rounded-lg bg-[#FFF9F1]/90 border border-[#E6D7C8] text-[#6B5344] hover:text-[#49352D] cursor-pointer whitespace-nowrap shrink-0"
                              title={t.pinyinLabel}
                            >
                              {t.pinyinLabel}: {settings.showPinyin ? t.on : t.off}
                            </button>
                          )}
                        </div>

                        {/* MODE 1: VOCABULARY — Anchored upper prompt + stable scrollable reveal zone */}
                        {effectiveMode === 'vocab' && (
                          <div
                            className="relative z-10 flex-1 min-h-0 flex flex-col cursor-pointer select-none"
                            onClick={(e) => {
                              if ((e.target as HTMLElement).closest('button')) return;
                              advanceCardDisclosure('pointer');
                            }}
                          >
                            {/* Upper section: stays anchored at top with zero vertical shift on reveal */}
                            <div className="shrink-0 flex flex-col items-center justify-center pt-2.5 pb-2.5 border-b border-[#E6D7C8]/60 text-center">
                              {isChineseFront ? (
                                <>
                                  <p className="font-chinese text-4xl sm:text-6xl font-bold text-[#49352D] tracking-wide leading-tight select-all">
                                    {currentCard.hanzi}
                                  </p>
                                  {currentCard.traditional &&
                                    currentCard.traditional !== currentCard.hanzi && (
                                      <p className="mt-1 text-xs font-semibold text-[#8C7568]">
                                        {t.traditionalLabel}{' '}
                                        <span className="font-chinese">
                                          {currentCard.traditional}
                                        </span>
                                      </p>
                                    )}
                                  <div className="mt-2.5 min-h-[36px] flex items-center justify-center gap-2.5 flex-wrap">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        playCurrentMandarin();
                                      }}
                                      aria-label="Play pronunciation"
                                      className={`pressable-sm w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                                        isSpeaking
                                          ? 'bg-[#E98F9C] text-white scale-105'
                                          : 'bg-[#FAD7DC]/80 text-[#49352D] hover:bg-[#F4B5BE]'
                                      }`}
                                    >
                                      {isLoadingAudio ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                      ) : (
                                        <Volume2 className="w-5 h-5" />
                                      )}
                                    </button>
                                    {settings.showPinyin && (
                                      <span className="text-lg sm:text-xl font-bold text-[#6B5344]">
                                        {currentCard.pinyin}
                                      </span>
                                    )}
                                  </div>
                                  {currentCard.cantoneseJyutping && (
                                    <CollapsibleRow
                                      open={settings.showPinyin}
                                      instant={isInstantInput}
                                    >
                                      <div className="pt-1.5">
                                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FBF3E8] border border-[#E8D5BE] text-[11px] font-bold text-[#6B5344]">
                                          <span className="text-[#8C7568]">{t.cantoneseLabel}</span>
                                          <span>{currentCard.cantoneseJyutping}</span>
                                        </div>
                                      </div>
                                    </CollapsibleRow>
                                  )}
                                </>
                              ) : (
                                <>
                                  <p className="text-2xl sm:text-3xl font-bold text-[#49352D] leading-snug px-2">
                                    {primaryMeaning}
                                  </p>
                                  {(currentCard.level || currentCard.grammar) && (
                                    <p className="text-xs font-semibold text-[#8C7568] mt-1">
                                      {currentCard.level}
                                      {currentCard.grammar ? ` · ${currentCard.grammar}` : ''}
                                    </p>
                                  )}
                                </>
                              )}
                            </div>

                            {/* Lower section: fixed-stage scrollable reveal zone (zero height jump for 1–5 buttons) */}
                            <div
                              data-card-scroll="true"
                              className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col items-center px-1 pt-2.5 pb-1"
                            >
                              {!isRevealed ? (
                                <div className="my-auto flex flex-col items-center gap-1 opacity-65">
                                  <p className="text-xs font-semibold text-[#8C7568]">
                                    {isChineseFront ? t.tapToRevealEn : t.tapToRevealZh}
                                  </p>
                                </div>
                              ) : (
                                <div
                                  data-instant={isInstantInput ? 'true' : undefined}
                                  className="card-reveal-enter my-auto w-full flex flex-col items-center gap-2"
                                >
                                  {isChineseFront ? (
                                    <div className="px-4 py-2.5 rounded-2xl bg-[#FFFDF9]/90 border border-[#CEDBC0] w-full text-center">
                                      <p className="text-xl sm:text-2xl font-bold text-[#49352D] leading-snug">
                                        {primaryMeaning}
                                      </p>
                                      {(currentCard.level || currentCard.grammar) && (
                                        <p className="text-xs font-semibold text-[#8C7568] mt-0.5">
                                          {currentCard.level}
                                          {currentCard.grammar
                                            ? ` · ${currentCard.grammar}`
                                            : ''}
                                        </p>
                                      )}
                                      {bridgeNoteText && (
                                        <p className="text-xs font-bold text-[#8A5A2B] mt-1.5">
                                          {bridgeNoteText}
                                        </p>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="px-4 py-3 rounded-2xl bg-[#FFFDF9]/90 border border-[#CEDBC0] w-full text-center">
                                      <p className="font-chinese text-4xl sm:text-5xl font-bold text-[#49352D] leading-tight select-all">
                                        {currentCard.hanzi}
                                      </p>
                                      {currentCard.traditional &&
                                        currentCard.traditional !== currentCard.hanzi && (
                                          <p className="mt-1 text-xs font-semibold text-[#8C7568]">
                                            {t.traditionalLabel}{' '}
                                            <span className="font-chinese">
                                              {currentCard.traditional}
                                            </span>
                                          </p>
                                        )}
                                      <div className="mt-2.5 flex items-center justify-center gap-2.5">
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
                                        <p className="mt-1 text-xs font-bold text-[#8C7568]">
                                          {t.cantoneseLabel}{' '}
                                          <span className="text-[#6B5344]">
                                            {currentCard.cantoneseJyutping}
                                          </span>
                                        </p>
                                      )}
                                      {bridgeNoteText && (
                                        <p className="text-xs font-bold text-[#8A5A2B] mt-1.5">
                                          {bridgeNoteText}
                                        </p>
                                      )}
                                    </div>
                                  )}

                                  {renderExampleSentenceBox(currentCard.exampleSentence)}

                                  {/* Secondary back: German smooth progressive disclosure */}
                                  {secondaryGerman && (
                                    <div className="w-full flex flex-col items-center">
                                      <CollapsibleRow
                                        open={!showGerman}
                                        instant={isInstantInput}
                                        className="w-full"
                                      >
                                        <div className="w-full flex items-center justify-between gap-2 px-1 pt-0.5">
                                          <p className="text-xs font-medium text-[#8C7568]/75 italic truncate">
                                            🇩🇪 {secondaryGerman}
                                          </p>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setLastInputMode('pointer');
                                              setShowGerman(true);
                                            }}
                                            className="pressable-sm shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5EBE0]/90 hover:bg-[#EADFD2] border border-[#E0CFC0] text-[11px] font-bold text-[#6B5344] cursor-pointer"
                                          >
                                            <Eye className="w-3 h-3" />
                                            <span>{t.showGermanBtn}</span>
                                          </button>
                                        </div>
                                      </CollapsibleRow>
                                      <CollapsibleRow
                                        open={showGerman}
                                        instant={isInstantInput}
                                        className="w-full"
                                      >
                                        <div className="px-3.5 py-2 rounded-xl bg-[#F5EBE0]/70 border border-[#E0CFC0] w-full text-center">
                                          <p className="text-xs sm:text-sm font-semibold text-[#6B5344]">
                                            <span className="text-[11px] uppercase tracking-wide text-[#8C7568] mr-1">
                                              🇩🇪 {t.showGermanBtn}:
                                            </span>
                                            {secondaryGerman}
                                          </p>
                                        </div>
                                      </CollapsibleRow>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                      {/* MODE 2: WRITING PRACTICE */}
                      {effectiveMode === 'writing' && (
                        <div
                          data-card-scroll="true"
                          className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar py-2 flex flex-col items-center text-center"
                        >
                          {!isRevealed ? (
                            <form
                              onSubmit={handleCheckWriting}
                              className="my-auto w-full max-w-md mx-auto flex flex-col items-center"
                            >
                              <p className="text-2xl sm:text-3xl font-bold text-[#49352D]">
                                {primaryMeaning}
                              </p>
                              <p className="text-xs font-semibold text-[#8C7568] mt-1">
                                {currentCard.grammar || 'Word'} · {currentCard.level || 'HSK 1'}
                                {settings.showPinyin ? ` · Pinyin: ${currentCard.pinyin}` : ''}
                              </p>
                              {secondaryGerman && (
                                <div className="mt-2">
                                  {showGerman ? (
                                    <p className="text-xs font-semibold text-[#6B5344]">
                                      🇩🇪 {secondaryGerman}
                                    </p>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setShowGerman(true)}
                                      className="text-[11px] font-bold text-[#8C7568] hover:text-[#49352D] underline cursor-pointer"
                                    >
                                      🇩🇪 {t.showGermanBtn}
                                    </button>
                                  )}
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
                                  className="w-full h-13 px-4 pr-20 rounded-2xl bg-[#FFFDF9] border-2 border-[#C5D4B3] focus:border-[#8FA47D] focus:outline-none font-chinese text-xl font-bold text-[#49352D] placeholder:font-sans placeholder:text-sm placeholder:font-semibold placeholder:text-[#A39286] text-center shadow-2xs"
                                />

                                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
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
                                  <Keyboard className="w-4 h-4 text-[#8C7568]" aria-hidden="true" />
                                </div>
                              </div>

                              <button
                                type="submit"
                                className="pressable mt-4 inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-[#8FA47D] hover:bg-[#7F946D] text-white font-bold text-sm shadow-xs cursor-pointer"
                              >
                                <Check className="w-4 h-4 stroke-[2.6]" />
                                <span>{t.checkBtn}</span>
                              </button>
                            </form>
                          ) : (
                            <div
                              data-instant={isInstantInput ? 'true' : undefined}
                              className="card-reveal-enter my-auto w-full max-w-md mx-auto flex flex-col items-center"
                            >
                              <p className="text-sm font-bold text-[#6B5344]">
                                {primaryMeaning}
                              </p>
                              <p className="mt-2 font-chinese text-5xl sm:text-6xl font-bold text-[#49352D] tracking-wide">
                                {currentCard.hanzi}
                              </p>
                              {currentCard.traditional &&
                                currentCard.traditional !== currentCard.hanzi && (
                                  <p className="mt-1 text-xs font-semibold text-[#8C7568]">
                                    {t.traditionalLabel}{' '}
                                    <span className="font-chinese">
                                      {currentCard.traditional}
                                    </span>
                                  </p>
                                )}

                              <div className="mt-3 flex items-center justify-center gap-2.5">
                                <span className="text-xl font-bold text-[#6B5344]">
                                  {currentCard.pinyin}
                                </span>
                                <button
                                  onClick={() => playCurrentMandarin()}
                                  aria-label="Mandarin audio"
                                  className={`pressable-sm w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${
                                    isSpeaking
                                      ? 'bg-[#8FA47D] text-white scale-105'
                                      : 'bg-[#DCE5D0] text-[#49352D] hover:bg-[#C9D6B8]'
                                  }`}
                                >
                                  {isLoadingAudio ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Volume2 className="w-5 h-5" />
                                  )}
                                </button>
                              </div>
                              {currentCard.cantoneseJyutping && (
                                <p className="mt-1.5 text-xs font-bold text-[#8C7568]">
                                  {t.cantoneseLabel}{' '}
                                  <span className="text-[#6B5344]">
                                    {currentCard.cantoneseJyutping}
                                  </span>
                                </p>
                              )}

                              <div className="mt-3.5 w-full bg-[#FFFDF9] border border-[#C9D6B8] rounded-2xl p-3 text-xs sm:text-sm">
                                {writingSubmitted && writingInput.trim().length > 0 ? (
                                  normalizeHanziForCheck(writingInput) ===
                                  normalizeHanziForCheck(currentCard.hanzi) ? (
                                    <div className="flex items-center justify-center gap-2 text-[#557042] font-bold">
                                      <Check className="w-4 h-4 stroke-[2.6]" />
                                      <span>
                                        {t.perfectWritten}{' '}
                                        <span className="font-chinese text-base">
                                          {writingInput.trim()}
                                        </span>
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4 text-[#6B5344] font-semibold">
                                      <span>
                                        {t.yourInput}{' '}
                                        <strong className="font-chinese text-base text-[#C86D7A]">
                                          {writingInput.trim()}
                                        </strong>
                                      </span>
                                      <span aria-hidden="true">→</span>
                                      <span>
                                        {t.correctAnswer}{' '}
                                        <strong className="font-chinese text-base text-[#557042]">
                                          {currentCard.hanzi}
                                        </strong>
                                      </span>
                                    </div>
                                  )
                                ) : (
                                  <p className="text-[#8C7568] font-semibold">
                                    {t.compareHint}
                                  </p>
                                )}
                              </div>
                              {currentCard.exampleSentence && (
                                <div className="mt-2.5 w-full">
                                  {renderExampleSentenceBox(currentCard.exampleSentence)}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* MODE 3: LISTENING PRACTICE (Mandarin audio only on front) */}
                      {effectiveMode === 'listening' && (
                        <div
                          data-card-scroll="true"
                          className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar py-3 flex flex-col items-center text-center"
                        >
                          {!isRevealed ? (
                            <div className="my-auto flex flex-col items-center justify-center py-2">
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
                                  onClick={() => playCurrentMandarin()}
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
                                  onClick={() => playCurrentMandarin(true)}
                                  className="pressable mt-4 px-3.5 py-1.5 rounded-full bg-[#FFFDF9] border border-[#E6D7C8] text-xs font-bold text-[#6B5344] hover:text-[#49352D] cursor-pointer"
                                >
                                  {t.playSlowBtn}
                                </button>
                              )}
                            </div>
                          ) : (
                            <div
                              data-instant={isInstantInput ? 'true' : undefined}
                              className="card-reveal-enter my-auto w-full max-w-md mx-auto flex flex-col items-center"
                            >
                              <p className="font-chinese text-3xl sm:text-4xl font-bold text-[#49352D] leading-snug">
                                {currentCard.hanzi}
                              </p>

                              <div className="mt-3 flex items-center justify-center gap-2.5">
                                <span className="text-base sm:text-lg font-bold text-[#6B5344]">
                                  {currentCard.pinyin}
                                </span>
                                <button
                                  onClick={() => playCurrentMandarin()}
                                  aria-label="Mandarin Satz erneut anhören"
                                  className={`pressable-sm w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                                    isSpeaking
                                      ? 'bg-[#E98F9C] text-white scale-105'
                                      : 'bg-[#FAD7DC] text-[#49352D] hover:bg-[#F4B5BE]'
                                  }`}
                                >
                                  <Volume2 className="w-4 h-4" />
                                </button>
                              </div>
                              {currentCard.cantoneseJyutping && (
                                <p className="mt-1.5 text-xs font-bold text-[#8C7568]">
                                  {t.cantoneseLabel}{' '}
                                  <span className="text-[#6B5344]">
                                    {currentCard.cantoneseJyutping}
                                  </span>
                                </p>
                              )}

                              {/* Primary English meaning box — secondary German revealed progressively */}
                              <div className="mt-5 w-full bg-[#EFE7DC]/90 border border-[#DFD1C1] rounded-2xl px-4 py-3 text-center">
                                <span className="text-sm sm:text-base font-bold text-[#49352D]">
                                  {primaryMeaning}
                                </span>
                              </div>

                              {secondaryGerman && (
                                <div className="mt-2.5 w-full flex flex-col items-center">
                                  <CollapsibleRow
                                    open={!showGerman}
                                    instant={isInstantInput}
                                    className="w-full"
                                  >
                                    <div className="w-full flex items-center justify-between gap-2 px-1">
                                      <p className="text-xs font-medium text-[#8C7568]/75 italic truncate">
                                        🇩🇪 {secondaryGerman}
                                      </p>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setLastInputMode('pointer');
                                          setShowGerman(true);
                                        }}
                                        className="pressable-sm shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5EBE0]/90 hover:bg-[#EADFD2] border border-[#E0CFC0] text-[11px] font-bold text-[#6B5344] cursor-pointer"
                                      >
                                        <Eye className="w-3 h-3" />
                                        <span>{t.showGermanBtn}</span>
                                      </button>
                                    </div>
                                  </CollapsibleRow>
                                  <CollapsibleRow
                                    open={showGerman}
                                    instant={isInstantInput}
                                    className="w-full"
                                  >
                                    <div className="px-3.5 py-2 rounded-xl bg-[#F5EBE0]/70 border border-[#E0CFC0] w-full text-center">
                                      <p className="text-xs sm:text-sm font-semibold text-[#6B5344]">
                                        🇩🇪 {secondaryGerman}
                                      </p>
                                    </div>
                                  </CollapsibleRow>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="relative z-10 shrink-0 flex items-end justify-between h-[46px] sm:h-[56px] pointer-events-none">
                        <div className="flex items-center">
                          {effectiveMode === 'writing' && (
                            <div className="-mb-2 -ml-1">
                              <AnimatedMascotScene
                                mascot={isRevealed ? 'craftyCreator' : 'artistKitty'}
                                className="w-16 h-13 sm:w-20 sm:h-16"
                                showAccents={isRevealed}
                                idleMotion="breathe"
                              />
                            </div>
                          )}
                          {effectiveMode === 'listening' && (
                            <div className="-mb-2 -ml-1">
                              <AnimatedMascotScene
                                mascot={slowAudio ? 'singingRain' : 'musicMakers'}
                                className="w-18 h-14 sm:w-20 sm:h-16"
                                isAudioPlaying={isSpeaking}
                                idleMotion="float"
                              />
                            </div>
                          )}
                        </div>
                        <div className="-mb-2 -mr-1">
                          {effectiveMode === 'vocab' && renderCardIllustration(currentCard)}
                        </div>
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
