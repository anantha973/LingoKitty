import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Plus,
  BookOpen,
  Pencil,
  Headphones,
  X,
  Check,
  CheckCircle2,
  Play,
  Search,
  Volume2,
  Loader2,
  ChevronRight,
} from 'lucide-react';
import {
  CardSrsState,
  Deck,
  DeckIllustrationType,
  DeckTheme,
  Flashcard,
  SessionModeFilter,
  StudyDirection,
  StudyMode,
  UiLanguage,
} from '../types';
import { DeckStickerArtwork } from './KawaiiIllustrations';
import { AnimatedMascotScene } from './AnimatedMascotScene';
import {
  AnimatedModal,
  ScaleProgressBar,
  SlidingPillSwitcher,
} from './MotionPrimitives';
import { CUSTOM_DECK_STICKER_CHOICES } from '../data/mascotRegistry';
import { getUiStrings } from '../data/uiStrings';
import { useMandarinSpeech } from '../hooks/useMandarinSpeech';
import {
  cardSupportsMode,
  getSupportedModesForCard,
  normalizeStudyDirection,
} from '../utils/confidenceLoopEngine';
import { getCardProgressSummary } from '../utils/srsEngine';

interface DecksSectionProps {
  decks: Deck[];
  cards: Flashcard[];
  srsMap: Record<string, CardSrsState>;
  selectedDeckId: string | null;
  onSelectDeckDetail: (deckId: string | null) => void;
  studyDirection: StudyDirection;
  onUpdateDirection: (dir: StudyDirection) => void;
  uiLanguage?: UiLanguage;
  onStartDeckStudy: (deckId: string, initialMode?: SessionModeFilter) => void;
  onCreateDeck: (
    title: string,
    category: string,
    theme: DeckTheme,
    illustration: DeckIllustrationType
  ) => void;
  onAddCard: (card: Omit<Flashcard, 'id'>) => void;
  onModalOpenChange?: (open: boolean) => void;
  closeTopModalRef?: React.MutableRefObject<(() => boolean) | null>;
}

const INITIAL_PREVIEW_LIMIT = 50;

export const DecksSection: React.FC<DecksSectionProps> = ({
  decks,
  cards,
  srsMap,
  selectedDeckId,
  onSelectDeckDetail,
  studyDirection,
  onUpdateDirection,
  uiLanguage = 'en',
  onStartDeckStudy,
  onCreateDeck,
  onAddCard,
  onModalOpenChange,
  closeTopModalRef,
}) => {
  const t = getUiStrings(uiLanguage).decks;
  const activeDirection = normalizeStudyDirection(studyDirection);

  const [showNewDeckModal, setShowNewDeckModal] = useState(false);
  const [addCardModalOpen, setAddCardModalOpen] = useState(false);
  const [addCardDeckId, setAddCardDeckId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('__ALL__');

  useEffect(() => {
    onModalOpenChange?.(showNewDeckModal || addCardModalOpen);
  }, [showNewDeckModal, addCardModalOpen, onModalOpenChange]);

  useEffect(() => {
    if (!closeTopModalRef) return;
    closeTopModalRef.current = () => {
      if (addCardModalOpen) {
        setAddCardModalOpen(false);
        return true;
      }
      if (showNewDeckModal) {
        setShowNewDeckModal(false);
        return true;
      }
      return false;
    };
    return () => {
      closeTopModalRef.current = null;
    };
  }, [addCardModalOpen, showNewDeckModal, closeTopModalRef]);

  const openAddCardModal = (deckId: string) => {
    setAddCardDeckId(deckId);
    setAddCardModalOpen(true);
  };

  // Deck Detail sub-view local state
  const [selectedStartMode, setSelectedStartMode] = useState<SessionModeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_PREVIEW_LIMIT);
  const [playingCardId, setPlayingCardId] = useState<string | null>(null);

  const { speak, stopSpeech, isSpeaking, isLoadingAudio } = useMandarinSpeech();

  // New Deck Form State
  const [deckTitle, setDeckTitle] = useState('');
  const [deckCategory, setDeckCategory] = useState('Vocabulary');
  const [deckTheme, setDeckTheme] = useState<DeckTheme>('pink');
  const [deckIllustration, setDeckIllustration] = useState<DeckIllustrationType>('flower');

  // New Card Form State
  const [cardHanzi, setCardHanzi] = useState('');
  const [cardPinyin, setCardPinyin] = useState('');
  const [cardEnglish, setCardEnglish] = useState('');
  const [cardGerman, setCardGerman] = useState('');
  const [cardGrammar, setCardGrammar] = useState('Noun');
  const [cardMode, setCardMode] = useState<StudyMode>('vocab');

  const activeDeck = useMemo(
    () => (selectedDeckId ? decks.find((d) => d.id === selectedDeckId) ?? null : null),
    [decks, selectedDeckId]
  );

  // Track directional subview transitions (Decks Grid -> Deck Detail = push, Deck Detail -> Decks Grid = pop)
  const prevDeckIdRef = useRef<string | null>(selectedDeckId);
  const subviewAnimClassRef = useRef<string>('');
  if (selectedDeckId !== prevDeckIdRef.current) {
    if (selectedDeckId && !prevDeckIdRef.current) {
      subviewAnimClassRef.current = 'view-push';
    } else if (!selectedDeckId && prevDeckIdRef.current) {
      subviewAnimClassRef.current = 'view-pop';
    } else {
      subviewAnimClassRef.current = 'view-enter';
    }
    prevDeckIdRef.current = selectedDeckId;
  }

  // iOS-style left-edge horizontal swipe-back on Deck Detail
  const detailSurfaceRef = useRef<HTMLDivElement>(null);
  const edgeSwipeTimerRef = useRef<number | null>(null);
  const isPoppingRef = useRef(false);
  const edgeSwipeRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    startTime: number;
    fromLeftEdge: boolean;
    axis: 'none' | 'x' | 'y';
  } | null>(null);

  useEffect(() => {
    return () => {
      if (edgeSwipeTimerRef.current !== null) {
        window.clearTimeout(edgeSwipeTimerRef.current);
      }
    };
  }, []);

  const resetEdgeSwipeTransform = () => {
    const el = detailSurfaceRef.current;
    if (!el) return;
    el.style.transition = 'transform 200ms var(--ease-out), opacity 180ms ease';
    el.style.transform = 'translate3d(0, 0, 0)';
    el.style.opacity = '1';
  };

  // Reset detail filters and stop preview speech when switching decks
  useEffect(() => {
    setSelectedStartMode('all');
    setSearchQuery('');
    setVisibleLimit(INITIAL_PREVIEW_LIMIT);
    setPlayingCardId(null);
    isPoppingRef.current = false;
    edgeSwipeRef.current = null;
    stopSpeech();
  }, [selectedDeckId, stopSpeech]);

  useEffect(() => {
    if (!isSpeaking && !isLoadingAudio) {
      setPlayingCardId(null);
    }
  }, [isSpeaking, isLoadingAudio]);

  const activeDeckCards = useMemo(
    () => (activeDeck ? cards.filter((c) => c.deckId === activeDeck.id) : []),
    [activeDeck, cards]
  );

  const filteredPreviewCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeDeckCards;
    return activeDeckCards.filter((card) => {
      const hanziMatch = card.hanzi.toLowerCase().includes(q);
      const tradMatch = card.traditional?.toLowerCase().includes(q) ?? false;
      const pinyinMatch = card.pinyin.toLowerCase().includes(q);
      const englishMatch = (card.english ?? '').toLowerCase().includes(q);
      const germanMatch = (card.german ?? '').toLowerCase().includes(q);
      return hanziMatch || tradMatch || pinyinMatch || englishMatch || germanMatch;
    });
  }, [activeDeckCards, searchQuery]);

  const handlePlayPreviewCard = (card: Flashcard) => {
    setPlayingCardId(card.id);
    speak(card.hanzi, {
      audioUrl: card.audioUrl,
      slowUrl: card.audioSlowUrl,
    });
  };

  const categories = ['__ALL__', ...Array.from(new Set(decks.map((d) => d.category)))];
  const filteredDecks =
    selectedCategory === '__ALL__'
      ? decks
      : decks.filter((d) => d.category === selectedCategory);

  const handleCreateDeckSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deckTitle.trim()) return;
    onCreateDeck(
      deckTitle.trim(),
      deckCategory.trim() || 'General',
      deckTheme,
      deckIllustration
    );
    setDeckTitle('');
    setShowNewDeckModal(false);
  };

  const handleAddCardSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addCardDeckId || !cardHanzi.trim() || !cardEnglish.trim()) return;
    onAddCard({
      deckId: addCardDeckId,
      hanzi: cardHanzi.trim(),
      pinyin: cardPinyin.trim() || '—',
      english: cardEnglish.trim(),
      german: cardGerman.trim() || cardEnglish.trim(),
      grammar: cardGrammar.trim() || 'Word',
      level: 'Custom',
      mode: cardMode,
      learned: false,
    });
    setCardHanzi('');
    setCardPinyin('');
    setCardEnglish('');
    setCardGerman('');
    setAddCardModalOpen(false);
  };

  const renderIllustration = (type: DeckIllustrationType) => (
    <DeckStickerArtwork illustration={type} className="w-15 h-15" />
  );

  const renderDeckDetailView = (deck: Deck) => {
    const total = activeDeckCards.length;
    const learned = activeDeckCards.filter(
      (c) => getCardProgressSummary(srsMap, c).confident
    ).length;
    const masteryPct = total > 0 ? Math.round((learned / total) * 100) : 0;

    const vocabCount = activeDeckCards.filter((c) => cardSupportsMode(c, 'vocab')).length;
    const writingCount = activeDeckCards.filter((c) =>
      cardSupportsMode(c, 'writing')
    ).length;
    const listeningCount = activeDeckCards.filter((c) =>
      cardSupportsMode(c, 'listening')
    ).length;
    const allModesCount = activeDeckCards.reduce(
      (sum, c) => sum + getSupportedModesForCard(c).length,
      0
    );

    const progressFill =
      deck.theme === 'pink'
        ? 'bg-[#E98F9C]'
        : deck.theme === 'sage'
        ? 'bg-[#A9B99A]'
        : deck.theme === 'lavender'
        ? 'bg-[#B48EB9]'
        : 'bg-[#C89D7C]';

    const heroAccentBg =
      deck.theme === 'pink'
        ? 'bg-[#FCECEF]/70 border-[#F2CFD6]'
        : deck.theme === 'sage'
        ? 'bg-[#EDF1E4]/80 border-[#D5E0C6]'
        : deck.theme === 'lavender'
        ? 'bg-[#F5ECF7]/80 border-[#DECBE2]'
        : 'bg-[#FAF3EA] border-[#E6D7C8]';

    const visibleCards = filteredPreviewCards.slice(0, visibleLimit);
    const remainingCount = Math.max(0, filteredPreviewCards.length - visibleCards.length);

    const modeOptions: {
      id: SessionModeFilter;
      label: string;
      count: number;
      activeClass: string;
      icon?: React.FC<{ className?: string }>;
    }[] = [
      {
        id: 'all',
        label: t.allModesOpt,
        count: allModesCount,
        activeClass: 'bg-[#49352D] text-[#FFF9F3] border-[#49352D]',
      },
      {
        id: 'vocab',
        label: t.vocabTag,
        count: vocabCount,
        activeClass: 'bg-[#FAD7DC] text-[#49352D] border-[#E598A4]',
        icon: BookOpen,
      },
      {
        id: 'writing',
        label: t.writingTag,
        count: writingCount,
        activeClass: 'bg-[#E3ECD6] text-[#49352D] border-[#A9B99A]',
        icon: Pencil,
      },
      {
        id: 'listening',
        label: t.listeningTag,
        count: listeningCount,
        activeClass: 'bg-[#F5DCEB] text-[#49352D] border-[#D8A7C4]',
        icon: Headphones,
      },
    ];

    return (
      <div
        ref={detailSurfaceRef}
        onTouchStart={(e) => {
          if (edgeSwipeRef.current !== null || isPoppingRef.current || e.touches.length !== 1) {
            return;
          }
          const target = e.target as HTMLElement | null;
          if (target?.closest('input, textarea, select, [data-no-swipe-back="true"]')) {
            return;
          }
          const touch = e.touches[0];
          if (!touch) return;
          edgeSwipeRef.current = {
            id: touch.identifier,
            startX: touch.clientX,
            startY: touch.clientY,
            startTime: performance.now(),
            fromLeftEdge: touch.clientX <= 32,
            axis: 'none',
          };
        }}
        onTouchMove={(e) => {
          const track = edgeSwipeRef.current;
          if (!track || isPoppingRef.current) return;
          const touch = Array.from(e.touches).find((item) => item.identifier === track.id);
          if (!touch) return;
          const dx = touch.clientX - track.startX;
          const dy = touch.clientY - track.startY;

          if (track.axis === 'none') {
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
            const qualifiesRightward = track.fromLeftEdge
              ? dx > 0 && dx >= Math.abs(dy)
              : dx > 14 && dx > Math.abs(dy) * 1.6;
            if (qualifiesRightward) {
              track.axis = 'x';
              if (detailSurfaceRef.current) {
                detailSurfaceRef.current.style.transition = 'none';
              }
            } else {
              track.axis = 'y';
              return;
            }
          }

          if (track.axis !== 'x') return;
          const el = detailSurfaceRef.current;
          if (!el) return;
          const dragX = Math.max(0, dx);
          el.style.transform = `translate3d(${dragX.toFixed(1)}px, 0, 0)`;
          el.style.opacity = String(Math.max(0.58, 1 - dragX / 480));
        }}
        onTouchEnd={(e) => {
          const track = edgeSwipeRef.current;
          if (!track) return;
          const touch = Array.from(e.changedTouches).find(
            (item) => item.identifier === track.id
          );
          if (!touch) return;
          edgeSwipeRef.current = null;
          if (track.axis !== 'x') return;

          const dragX = Math.max(0, touch.clientX - track.startX);
          const elapsedMs = Math.max(1, performance.now() - track.startTime);
          const velocity = dragX / elapsedMs;
          const shouldPop = dragX >= 85 || (dragX >= 34 && velocity > 0.35);

          if (shouldPop && detailSurfaceRef.current) {
            isPoppingRef.current = true;
            const el = detailSurfaceRef.current;
            el.style.transition = 'transform 160ms var(--ease-out), opacity 150ms ease';
            el.style.transform = 'translate3d(40%, 0, 0)';
            el.style.opacity = '0';
            if (edgeSwipeTimerRef.current !== null) {
              window.clearTimeout(edgeSwipeTimerRef.current);
            }
            edgeSwipeTimerRef.current = window.setTimeout(() => {
              edgeSwipeTimerRef.current = null;
              isPoppingRef.current = false;
              onSelectDeckDetail(null);
            }, 150);
          } else {
            resetEdgeSwipeTransform();
          }
        }}
        onTouchCancel={() => {
          edgeSwipeRef.current = null;
          resetEdgeSwipeTransform();
        }}
        className="touch-pan-y bg-[#FDF7F0] border border-[#E6D7C8] rounded-3xl p-4 sm:p-6 shadow-2xs space-y-4"
      >
        {/* Top Navigation Bar */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectDeckDetail(null)}
            className="pressable min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFFDF9] hover:bg-[#F5E9DC] border border-[#E6D7C8] text-xs sm:text-sm font-bold text-[#49352D] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t.backToDecks}</span>
          </button>

          <button
            type="button"
            onClick={() => openAddCardModal(deck.id)}
            className="pressable min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFFDF9] hover:bg-[#F5E9DC] border border-[#E6D7C8] text-xs sm:text-sm font-bold text-[#49352D] cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>{t.addCardBtn}</span>
          </button>
        </div>

        {/* Deck Hero Summary Card */}
        <div className={`rounded-2xl border p-4 sm:p-5 ${heroAccentBg}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="inline-block text-[11px] font-bold uppercase tracking-wide text-[#8C7568]">
                {deck.category}
              </span>
              <h1 className="text-xl sm:text-2xl font-bold text-[#49352D] leading-snug mt-0.5">
                {deck.title}
              </h1>
              {deck.subtitle && (
                <p className="text-xs sm:text-sm font-semibold text-[#6B5344] mt-1">
                  {deck.subtitle}
                </p>
              )}
            </div>
            <div className="shrink-0">
              <DeckStickerArtwork illustration={deck.illustration} className="w-18 h-18 sm:w-20 sm:h-20" />
            </div>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs font-bold text-[#6B5344] mb-1.5 tabular-nums">
              <span>
                {learned} / {total} {t.cardsLabel}
              </span>
              <span>{t.masteryLabel(masteryPct)}</span>
            </div>
            <ScaleProgressBar
              percent={masteryPct}
              minNonZeroPct={6}
              trackClassName="bg-[#FFFDF9] border border-[#E6D7C8]/70"
              fillClassName={progressFill}
              heightClassName="h-2.5"
            />
          </div>

          <button
            type="button"
            onClick={() => onStartDeckStudy(deck.id, selectedStartMode)}
            className="pressable mt-4 w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-[#E98F9C] hover:bg-[#DC7D8B] text-white text-sm sm:text-base font-bold shadow-xs cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{t.startStudying}</span>
          </button>
        </div>

        {/* Study Direction Switcher with Sliding Pill */}
        <div className="bg-[#FFFDF9] border border-[#E6D7C8] rounded-2xl p-3.5 sm:p-4">
          <p className="text-xs font-bold text-[#6B5344] mb-2.5">
            {t.studyDirectionTitle}
          </p>
          <SlidingPillSwitcher<StudyDirection>
            value={activeDirection}
            onChange={onUpdateDirection}
            role="radiogroup"
            ariaLabel={t.studyDirectionTitle}
            dataNoSwipeBack
            containerClassName="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#FDF7F0] border border-[#E6D7C8] p-1.5"
            indicatorBaseClassName="rounded-xl border shadow-2xs"
            options={[
              {
                value: 'zh-to-en',
                indicatorClassName: 'bg-[#FAD7DC]/75 border-[#E98F9C]',
                buttonClassName:
                  'pressable min-h-[56px] text-left px-3 py-2 rounded-xl cursor-pointer',
                renderContent: (isActive) => (
                  <>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs sm:text-sm font-bold text-[#49352D]">
                        {t.dirZhEnLabel}
                      </span>
                      <Check
                        className={`w-4 h-4 text-[#C86D7A] shrink-0 transition-[transform,opacity] duration-150 ease-out ${
                          isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
                        }`}
                      />
                    </div>
                    <p className="text-[11px] font-semibold text-[#8C7568] mt-0.5 leading-snug">
                      {t.dirZhEnHint}
                    </p>
                  </>
                ),
              },
              {
                value: 'en-to-zh',
                indicatorClassName: 'bg-[#FAD7DC]/75 border-[#E98F9C]',
                buttonClassName:
                  'pressable min-h-[56px] text-left px-3 py-2 rounded-xl cursor-pointer',
                renderContent: (isActive) => (
                  <>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs sm:text-sm font-bold text-[#49352D]">
                        {t.dirEnZhLabel}
                      </span>
                      <Check
                        className={`w-4 h-4 text-[#C86D7A] shrink-0 transition-[transform,opacity] duration-150 ease-out ${
                          isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
                        }`}
                      />
                    </div>
                    <p className="text-[11px] font-semibold text-[#8C7568] mt-0.5 leading-snug">
                      {t.dirEnZhHint}
                    </p>
                  </>
                ),
              },
            ]}
          />
        </div>

        {/* Mode Quick-Select with Sliding Pill */}
        <div className="bg-[#FFFDF9] border border-[#E6D7C8] rounded-2xl p-3.5 sm:p-4">
          <p className="text-xs font-bold text-[#6B5344] mb-2.5">
            {t.studyModeTitle}
          </p>
          <SlidingPillSwitcher<SessionModeFilter>
            value={selectedStartMode}
            onChange={setSelectedStartMode}
            role="tablist"
            ariaLabel={t.studyModeTitle}
            dataNoSwipeBack
            containerClassName="flex flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar rounded-full bg-[#FDF7F0] border border-[#E6D7C8] p-1"
            indicatorBaseClassName="rounded-full border shadow-2xs"
            options={modeOptions.map((opt) => {
              const Icon = opt.icon;
              const isDisabled = opt.id !== 'all' && opt.count === 0;
              const indicatorClassName =
                opt.id === 'all'
                  ? 'bg-[#49352D] border-[#49352D]'
                  : opt.id === 'vocab'
                  ? 'bg-[#FAD7DC] border-[#E598A4]'
                  : opt.id === 'writing'
                  ? 'bg-[#E3ECD6] border-[#A9B99A]'
                  : 'bg-[#F5DCEB] border-[#D8A7C4]';
              return {
                value: opt.id,
                disabled: isDisabled,
                indicatorClassName,
                buttonClassName: `pressable-sm flex-1 min-w-fit min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 tabular-nums ${
                  isDisabled
                    ? 'text-[#B3A196] cursor-not-allowed'
                    : selectedStartMode === opt.id
                    ? opt.id === 'all'
                      ? 'text-[#FFF9F3] cursor-pointer'
                      : 'text-[#49352D] cursor-pointer'
                    : 'text-[#6B5344] hover:text-[#49352D] cursor-pointer'
                }`,
                renderContent: () => (
                  <>
                    {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                    <span>
                      {opt.label} ({opt.count})
                    </span>
                  </>
                ),
              };
            })}
          />
        </div>

        {/* Card Preview List */}
        <div className="bg-[#FFFDF9] border border-[#E6D7C8] rounded-2xl p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-[#49352D]">
              {t.cardsPreviewTitle} ({filteredPreviewCards.length})
            </h2>
            {filteredPreviewCards.length > visibleCards.length && (
              <span className="text-[11px] font-semibold text-[#8C7568] tabular-nums">
                {t.showingCount(visibleCards.length, filteredPreviewCards.length)}
              </span>
            )}
          </div>

          {/* Search Input */}
          <div className="relative mb-3">
            <Search className="w-4 h-4 text-[#8C7568] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleLimit(INITIAL_PREVIEW_LIMIT);
              }}
              placeholder={t.searchCardsPlaceholder}
              className="w-full min-h-[42px] pl-10 pr-9 py-2 rounded-xl bg-[#FDF7F0] border border-[#E6D7C8] text-xs sm:text-sm font-semibold text-[#49352D] placeholder:text-[#A39286] focus:outline-none focus:border-[#E98F9C]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="w-7 h-7 rounded-full hover:bg-[#EFE4D6] flex items-center justify-center text-[#8C7568] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Scrollable Card Rows */}
          {visibleCards.length === 0 ? (
            <p className="py-8 text-center text-xs sm:text-sm font-semibold text-[#8C7568]">
              {t.noMatchingCards}
            </p>
          ) : (
            <div className="max-h-[420px] sm:max-h-[500px] overflow-y-auto divide-y divide-[#EFE4D8] pr-0.5">
              {visibleCards.map((card) => {
                const cardSummary = getCardProgressSummary(srsMap, card);
                const isCardLearned = cardSummary.confident;
                const isThisPlaying = playingCardId === card.id && (isSpeaking || isLoadingAudio);
                const meaning = card.english || card.german;
                return (
                  <div
                    key={card.id}
                    className="py-2.5 flex items-center gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => handlePlayPreviewCard(card)}
                      aria-label={`Play ${card.hanzi}`}
                      className={`pressable-sm w-9 h-9 shrink-0 rounded-full flex items-center justify-center cursor-pointer ${
                        isThisPlaying
                          ? 'bg-[#E98F9C] text-white scale-105'
                          : 'bg-[#FAD7DC]/70 text-[#49352D] hover:bg-[#F4B5BE]'
                      }`}
                    >
                      {playingCardId === card.id && isLoadingAudio ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="font-chinese text-base sm:text-lg font-bold text-[#49352D] leading-snug">
                          {card.hanzi}
                        </span>
                        <span className="text-xs font-semibold text-[#8C7568]">
                          {card.pinyin}
                        </span>
                        {card.cantoneseJyutping && (
                          <span className="text-[11px] font-semibold text-[#A18879]">
                            · 粵 {card.cantoneseJyutping}
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-[#6B5344] truncate">
                        {meaning}
                      </p>
                    </div>

                    {isCardLearned ? (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E3ECD6] border border-[#C3D3B0] text-[11px] font-bold text-[#3F5232]">
                        <CheckCircle2 className="w-3 h-3" />
                        <span className="hidden sm:inline">{t.learnedBadge}</span>
                      </span>
                    ) : cardSummary.practiced ? (
                      <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full bg-[#F3E9DC] border border-[#DFCFC0] text-[11px] font-bold text-[#6B5344] tabular-nums">
                        {cardSummary.confidenceBucket}/5
                      </span>
                    ) : null}
                  </div>
                );
              })}

              {remainingCount > 0 && (
                <div className="pt-3 pb-1 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + INITIAL_PREVIEW_LIMIT)}
                    className="pressable min-h-[40px] px-4 py-2 rounded-full bg-[#FDF7F0] hover:bg-[#F5E9DC] border border-[#E6D7C8] text-xs font-bold text-[#49352D] cursor-pointer"
                  >
                    {t.showMoreCards(remainingCount)}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full max-w-4xl mx-auto">
      <div
        key={activeDeck ? activeDeck.id : 'decks-grid'}
        className={subviewAnimClassRef.current}
      >
      {activeDeck ? (
        renderDeckDetailView(activeDeck)
      ) : (
        /* Main Decks Grid Container */
        <div className="bg-[#FFF9F3] border border-[#E9D8C8] rounded-3xl p-4 sm:p-6 shadow-2xs">
          {/* Top Header Row with Hello Kitty Dreamer companion */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <AnimatedMascotScene
                mascot="dreamerKitty"
                className="w-14 h-14 shrink-0"
                accents={['heartPink', 'starGold']}
                idleMotion="float"
              />
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-[#49352D] leading-tight">
                  {t.title}
                </h1>
                <p className="text-xs font-semibold text-[#8C7568] mt-0.5">
                  {t.summary(decks.length, cards.length)}
                </p>
              </div>
            </div>

            <button
              onClick={() => setShowNewDeckModal(true)}
              className="pressable min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#E98F9C] hover:bg-[#DC7D8B] text-white text-xs sm:text-sm font-bold shadow-2xs cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[2.6]" />
              <span>{t.newDeck}</span>
            </button>
          </div>

          {/* Category Filter Tabs */}
          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-4 no-scrollbar"
            role="tablist"
            aria-label="Filter decks"
          >
            {categories.map((cat) => {
              const isActive = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedCategory(cat)}
                  className={`pressable-sm min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-bold border cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#49352D] text-[#FFF9F3] border-[#49352D]'
                      : 'bg-[#F8F1E7] text-[#6B5344] border-[#E9D8C8] hover:border-[#C7B2A3]'
                  }`}
                >
                  {cat === '__ALL__' ? t.allFilter : cat}
                </button>
              );
            })}
          </div>

          {/* Deck Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDecks.map((deck) => {
              const deckCards = cards.filter((c) => c.deckId === deck.id);
              const total = deckCards.length;
              const learned = deckCards.filter(
                (c) => getCardProgressSummary(srsMap, c).confident
              ).length;
              const progressPct = total > 0 ? Math.round((learned / total) * 100) : 0;

              const vocabCount = deckCards.filter((c) => cardSupportsMode(c, 'vocab')).length;
              const writingCount = deckCards.filter((c) =>
                cardSupportsMode(c, 'writing')
              ).length;
              const listeningCount = deckCards.filter((c) =>
                cardSupportsMode(c, 'listening')
              ).length;

              const progressFill =
                deck.theme === 'pink'
                  ? 'bg-[#E98F9C]'
                  : deck.theme === 'sage'
                  ? 'bg-[#A9B99A]'
                  : deck.theme === 'lavender'
                  ? 'bg-[#B48EB9]'
                  : 'bg-[#C89D7C]';

              return (
                <div
                  key={deck.id}
                  onClick={() => onSelectDeckDetail(deck.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectDeckDetail(deck.id);
                    }
                  }}
                  className="pressable hover-lift rounded-2xl border border-[#E9D8C8] bg-[#FFFDF9] p-4 flex flex-col justify-between hover:shadow-xs hover:border-[#D9C5B4] cursor-pointer"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold text-[#8C7568]">
                          {deck.category}
                        </span>
                        <h2 className="text-base font-bold text-[#49352D] mt-0.5 leading-snug">
                          {deck.title}
                        </h2>
                        {deck.subtitle && (
                          <p className="text-xs font-semibold text-[#8C7568] mt-0.5 line-clamp-2">
                            {deck.subtitle}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0">{renderIllustration(deck.illustration)}</div>
                    </div>

                    {/* Subtle Category Colours Breakdown */}
                    <div className="mt-3.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#49352D]">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#F4B5BE]/35 border border-[#E98F9C]/40">
                        <BookOpen className="w-3 h-3 text-[#C86D7A]" />
                        <span>
                          {vocabCount} {t.vocabTag}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#E8EEDD] border border-[#A9B99A]/50">
                        <Pencil className="w-3 h-3 text-[#5D734C]" />
                        <span>
                          {writingCount} {t.writingTag}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#E8D9EB]/70 border border-[#C9B3CE]">
                        <Headphones className="w-3 h-3 text-[#7D5987]" />
                        <span>
                          {listeningCount} {t.listeningTag}
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Progress Bar & Action Buttons */}
                  <div className="mt-4 pt-3 border-t border-[#E9D8C8]">
                    <div className="flex items-center justify-between text-xs font-bold text-[#6B5344] mb-1.5 tabular-nums">
                      <span>
                        {learned} / {total} {t.cardsLabel}
                      </span>
                      <span>{t.learnedPct(progressPct)}</span>
                    </div>
                    <ScaleProgressBar
                      percent={progressPct}
                      minNonZeroPct={6}
                      trackClassName="bg-[#F8F1E7] border border-[#E9D8C8]/60"
                      fillClassName={progressFill}
                      heightClassName="h-2"
                    />

                    <div className="mt-3.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDeckDetail(deck.id);
                        }}
                        className="pressable flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3.5 rounded-xl bg-[#E98F9C] hover:bg-[#DC7D8B] text-white text-xs font-bold cursor-pointer"
                      >
                        <span>{t.openDeckBtn}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openAddCardModal(deck.id);
                        }}
                        aria-label={`${t.addCardTitle} (${deck.title})`}
                        className="pressable min-h-[42px] inline-flex items-center justify-center gap-1 py-2 px-3 rounded-xl bg-[#F8F1E7] hover:bg-[#EFE4D6] border border-[#E9D8C8] text-[#49352D] text-xs font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t.cardBtn}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      </div>

      {/* Modal 1: Neues Deck erstellen */}
      <AnimatedModal
        open={showNewDeckModal}
        onClose={() => setShowNewDeckModal(false)}
        labelledBy="new-deck-title"
        maxWidthClass="max-w-md"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 id="new-deck-title" className="text-lg font-bold text-[#49352D]">
            {t.createDeckTitle}
          </h2>
          <button
            type="button"
            onClick={() => setShowNewDeckModal(false)}
            aria-label={t.cancel}
            className="pressable-sm w-9 h-9 rounded-full bg-[#F8F1E7] border border-[#E9D8C8] flex items-center justify-center text-[#6B5344] hover:text-[#49352D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreateDeckSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#6B5344] mb-1">
              {t.deckNameLabel}
            </label>
            <input
              type="text"
              required
              value={deckTitle}
              onChange={(e) => setDeckTitle(e.target.value)}
              placeholder={t.deckNamePlaceholder}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E9D8C8] text-sm font-bold text-[#49352D] focus:outline-none focus:border-[#E98F9C]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#6B5344] mb-1">
              {t.categoryLabel}
            </label>
            <input
              type="text"
              value={deckCategory}
              onChange={(e) => setDeckCategory(e.target.value)}
              placeholder="z.B. HSK 1, Alltag, Grammatik"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E9D8C8] text-sm font-bold text-[#49352D] focus:outline-none focus:border-[#E98F9C]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#6B5344] mb-1">
              {t.themeLabel}
            </label>
            <select
              value={deckTheme}
              onChange={(e) => setDeckTheme(e.target.value as DeckTheme)}
              className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E9D8C8] text-sm font-bold text-[#49352D]"
            >
              <option value="pink">Baby Pink</option>
              <option value="sage">Salbeigrün</option>
              <option value="cream">Creme Beige</option>
              <option value="lavender">Lavendel</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#6B5344] mb-1.5">
              {t.stickerLabel}
            </label>
            <div className="grid grid-cols-4 gap-2">
              {CUSTOM_DECK_STICKER_CHOICES.map((choice) => {
                const selected = deckIllustration === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() =>
                      setDeckIllustration(choice.id as DeckIllustrationType)
                    }
                    aria-label={choice.label}
                    className={`pressable-sm flex flex-col items-center justify-center p-2 rounded-2xl border cursor-pointer ${
                      selected
                        ? 'bg-[#FAD7DC]/70 border-[#E38B98] ring-2 ring-[#E38B98]/40'
                        : 'bg-[#FFFDF9] border-[#E9D8C8] hover:bg-[#F8F1E7]'
                    }`}
                  >
                    <AnimatedMascotScene
                      mascot={choice.mascotKey}
                      className="w-11 h-11"
                      showAccents={false}
                      idleMotion="none"
                    />
                    <span className="text-[10px] font-bold text-[#49352D] mt-1 truncate max-w-full">
                      {choice.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowNewDeckModal(false)}
              className="pressable min-h-[42px] px-4 py-2 rounded-full bg-[#F8F1E7] hover:bg-[#EFE4D6] border border-[#E9D8C8] text-xs font-bold text-[#6B5344] cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="pressable min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#E98F9C] hover:bg-[#DC7D8B] text-white text-xs font-bold shadow-2xs cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{t.saveDeck}</span>
            </button>
          </div>
        </form>
      </AnimatedModal>

      {/* Modal 2: Neue Karte zu Deck hinzufügen */}
      <AnimatedModal
        open={addCardModalOpen}
        onClose={() => setAddCardModalOpen(false)}
        labelledBy="new-card-title"
        maxWidthClass="max-w-md"
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 id="new-card-title" className="text-lg font-bold text-[#49352D]">
              {t.addCardTitle}
            </h2>
            <p className="text-xs font-semibold text-[#8C7568]">
              Deck: {decks.find((d) => d.id === addCardDeckId)?.title}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddCardModalOpen(false)}
            aria-label={t.cancel}
            className="pressable-sm w-9 h-9 rounded-full bg-[#F8F1E7] border border-[#E9D8C8] flex items-center justify-center text-[#6B5344] hover:text-[#49352D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleAddCardSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[#6B5344] mb-1">
              {t.hanziLabel}
            </label>
            <input
              type="text"
              lang="zh-CN"
              required
              value={cardHanzi}
              onChange={(e) => setCardHanzi(e.target.value)}
              placeholder="z.B. 苹果 oder 我想喝咖啡。"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E9D8C8] font-chinese text-base font-bold text-[#49352D] focus:outline-none focus:border-[#E98F9C]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#6B5344] mb-1">
              {t.pinyinLabel}
            </label>
            <input
              type="text"
              value={cardPinyin}
              onChange={(e) => setCardPinyin(e.target.value)}
              placeholder="z.B. píngguǒ"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E9D8C8] text-sm font-bold text-[#49352D] focus:outline-none focus:border-[#E98F9C]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#6B5344] mb-1">
              {t.englishMeaningLabel}
            </label>
            <input
              type="text"
              required
              value={cardEnglish}
              onChange={(e) => setCardEnglish(e.target.value)}
              placeholder="e.g. apple"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E9D8C8] text-sm font-bold text-[#49352D] focus:outline-none focus:border-[#E98F9C]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#6B5344] mb-1">
              {t.germanMeaningLabel}
            </label>
            <input
              type="text"
              value={cardGerman}
              onChange={(e) => setCardGerman(e.target.value)}
              placeholder="z.B. Apfel (optional)"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E9D8C8] text-sm font-bold text-[#49352D] focus:outline-none focus:border-[#E98F9C]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#6B5344] mb-1">
                {t.modeLabel}
              </label>
              <select
                value={cardMode}
                onChange={(e) => setCardMode(e.target.value as StudyMode)}
                className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E9D8C8] text-sm font-bold text-[#49352D]"
              >
                <option value="vocab">{t.vocabTag}</option>
                <option value="writing">{t.writingTag}</option>
                <option value="listening">{t.listeningTag}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#6B5344] mb-1">
                {t.grammarLabel}
              </label>
              <input
                type="text"
                value={cardGrammar}
                onChange={(e) => setCardGrammar(e.target.value)}
                placeholder="Nomen, Verb, Satz..."
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E9D8C8] text-sm font-bold text-[#49352D]"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setAddCardModalOpen(false)}
              className="pressable min-h-[42px] px-4 py-2 rounded-full bg-[#F8F1E7] hover:bg-[#EFE4D6] border border-[#E9D8C8] text-xs font-bold text-[#6B5344] cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="pressable min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#7F966B] hover:bg-[#6E855B] text-white text-xs font-bold shadow-2xs cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{t.addCardBtn}</span>
            </button>
          </div>
        </form>
      </AnimatedModal>
    </div>
  );
};
