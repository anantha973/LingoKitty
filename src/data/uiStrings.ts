import { UiLanguage } from '../types';

export function getUiStrings(lang: UiLanguage = 'en') {
  const isEn = lang === 'en';
  return {
    nav: {
      subtitle: isEn ? 'Learn Chinese' : 'Chinesisch Lernen',
      home: isEn ? 'Home' : 'Start',
      study: isEn ? 'Study' : 'Lernen',
      decks: 'Decks',
      progress: isEn ? 'Progress' : 'Fortschritt',
      settings: isEn ? 'Settings' : 'Einstellungen',
      motto: isEn
        ? 'Little steps, big progress.'
        : 'Kleine Schritte, großer Fortschritt.',
    },
    home: {
      studyToday: isEn ? 'Study Today' : 'Heute lernen',
      cardsWord: isEn ? 'cards' : 'Karten',
      studyNow: isEn ? 'Study Now' : 'Jetzt lernen',
      placementBtn: isEn ? 'Placement Test' : 'Einstufungstest',
      levelPrefix: isEn ? 'Level: HSK' : 'Niveau: HSK',
      calibratedTitle: (rLvl: number, rAcc: number, lLvl: number, lAcc: number) =>
        isEn
          ? `Calibrated for Cantonese → Mandarin · Reading HSK ${rLvl} (${rAcc}%) · Listening HSK ${lLvl} (${lAcc}%)`
          : `Kalibriert für Kantonesisch → Mandarin · Lesen HSK ${rLvl} (${rAcc}%) · Hören HSK ${lLvl} (${lAcc}%)`,
      calibratedDesc: isEn
        ? 'Familiar cognates are fast-tracked — true Mandarin differences stay in focus.'
        : 'Vertraute Kognate werden beschleunigt — echte Mandarin-Unterschiede bleiben im Fokus.',
      uncalibratedTitle: isEn
        ? 'Already speak Cantonese? Take the 2-minute placement test.'
        : 'Sprichst du schon Kantonesisch? Starte den 2-Minuten-Einstufungstest.',
      uncalibratedDesc: isEn
        ? 'We skip familiar words and test reading & Mandarin listening separately.'
        : 'Wir überspringen vertraute Wörter und testen Lesen & Mandarin-Hören getrennt.',
      retest: isEn ? 'Retake Test' : 'Neu testen',
      startTest: isEn ? 'Start Test' : 'Test starten',
      streak: isEn ? 'Day Streak' : 'Tage in Folge',
      totalCards: isEn ? 'Total Cards' : 'Karten gesamt',
      weeklyAccuracy: isEn ? 'Correct This Week' : 'Richtig diese Woche',
      myDecks: isEn ? 'My Decks' : 'Meine Decks',
      viewAll: isEn ? 'View all' : 'Alle anzeigen',
    },
    study: {
      title: isEn ? 'Study' : 'Lernen',
      slowMode: isEn ? '0.8× Slow' : '0.8× Langsam',
      normalMode: '1.0× Normal',
      speedSlowShort: '0.8×',
      speedNormalShort: '1.0×',
      switchDeck: isEn ? 'Switch deck' : 'Deck wechseln',
      modeBtn: isEn ? 'Mode' : 'Modus',
      allModes: isEn ? 'All Modes' : 'Alle Modi',
      allShort: isEn ? 'All' : 'Alle',
      vocab: isEn ? 'Vocab' : 'Vokabeln',
      vocabShort: isEn ? 'Vocab' : 'Vokab.',
      writing: isEn ? 'Writing' : 'Schreibübung',
      writeShort: isEn ? 'Write' : 'Schreib.',
      listening: isEn ? 'Listening' : 'Hörübung',
      listenShort: isEn ? 'Listen' : 'Hören',
      modeVocabDesc: isEn
        ? 'Learn characters, Pinyin & English meanings.'
        : 'Schriftzeichen, Pinyin & englische Bedeutung lernen.',
      modeWritingDesc: isEn
        ? 'Practice simplified characters from English prompts.'
        : 'Vereinfachte Zeichen per Tastatur üben.',
      modeListeningDesc: isEn
        ? 'Understand full Mandarin sentences via audio.'
        : 'Ganze Mandarin-Sätze über Audio verstehen.',
      finalCheck: isEn ? 'Final Check' : 'Abschluss-Check',
      masteredProgress: isEn ? 'confident' : 'sicher',
      roundDoneTitle: isEn
        ? 'Round Complete! 太棒了 ♡'
        : 'Runde abgeschlossen! 太棒了 ♡',
      roundDoneDesc: (n: number) =>
        isEn
          ? `All ${n} cards in this set are reinforced.`
          : `Alle ${n} Karten dieses Sets sind gefestigt.`,
      repeatRound: isEn ? 'New Review Round' : 'Neue Wiederholungsrunde',
      backOverview: isEn ? 'Back to Overview' : 'Zurück zur Übersicht',
      badgeVocab: isEn ? 'Vocab' : 'Vokabel',
      badgeWriting: isEn ? 'Writing' : 'Schreibübung',
      badgeListening: isEn ? 'Listening' : 'Hörübung',
      cantoneseDiff: isEn ? 'Cantonese ≠ Mandarin' : 'Kantonesisch ≠ Mandarin',
      cantoneseDiffShort: isEn ? 'Cantonese ≠' : 'Kant. ≠',
      pinyinLabel: 'Pinyin',
      cantoneseLabel: isEn ? 'Cantonese:' : 'Kantonesisch:',
      cantoneseInlineLabel: isEn ? 'Cantonese' : 'Kantonesisch',
      exampleLabel: isEn ? 'Example' : 'Beispiel',
      notesChip: isEn ? 'Notes' : 'Hinweis',
      playExampleLabel: isEn ? 'Play example sentence' : 'Beispielsatz abspielen',
      on: isEn ? 'On' : 'An',
      off: isEn ? 'Off' : 'Aus',
      traditionalLabel: isEn ? 'Traditional:' : 'Traditionell:',
      writingPlaceholder: isEn
        ? 'Type simplified Chinese characters...'
        : 'Vereinfachte Schriftzeichen eingeben...',
      checkBtn: isEn ? 'Check' : 'Überprüfen',
      perfectWritten: isEn ? 'Written perfectly:' : 'Perfekt geschrieben:',
      yourInput: isEn ? 'Your input:' : 'Deine Eingabe:',
      correctAnswer: isEn ? 'Correct:' : 'Richtig:',
      compareHint: isEn
        ? 'Compare the strokes and Pinyin pronunciation.'
        : 'Vergleiche die Striche und die Pinyin-Aussprache.',
      playSlowBtn: isEn ? 'Play slowly (0.8×)' : 'Langsam abspielen (0.8×)',
      showAnswer: isEn
        ? 'Show Answer'
        : 'Antwort zeigen',
      tapOrReveal: isEn
        ? 'Tap card or Reveal'
        : 'Karte tippen oder zeigen',
      tapToRevealEn: isEn
        ? 'Tap card or swipe up for English'
        : 'Tippen oder nach oben wischen für Englisch',
      tapToRevealZh: isEn
        ? 'Tap card or swipe up for Chinese'
        : 'Tippen oder nach oben wischen für Chinesisch',
      tapToRevealListen: isEn
        ? 'Tap card or swipe up to reveal'
        : 'Tippen oder nach oben wischen',
      tapForDetails: isEn
        ? 'Tap or swipe up for'
        : 'Tippen oder wischen für',
      tapAgainGerman: isEn
        ? 'Tap or swipe up for German'
        : 'Tippen oder wischen für Deutsch',
      showGermanBtn: isEn ? 'German' : 'Deutsch',
      germanHintBtn: isEn ? 'German hint' : 'Deutscher Hinweis',
      germanSecondaryLabel: isEn ? 'German (secondary):' : 'Deutsch (Sekundär):',
      swipeSkip: isEn ? 'Skip →' : 'Weiter →',
      swipeBack: isEn ? '← Previous' : '← Zurück',
      swipeRequeue: isEn ? '← Re-queue' : '← Später',
      ratings: isEn
        ? [
            { key: '1' as const, label: '1 · Again', sub: 'now' },
            { key: '2' as const, label: '2 · Hard', sub: 'short' },
            { key: '3' as const, label: '3 · Okay', sub: 'mid' },
            { key: '4' as const, label: '4 · Good', sub: 'solid' },
            { key: '5' as const, label: '5 · Easy', sub: 'fast-track' },
          ]
        : [
            { key: '1' as const, label: '1 · Nochmal', sub: 'sofort' },
            { key: '2' as const, label: '2 · Schwer', sub: 'kurz' },
            { key: '3' as const, label: '3 · Geht', sub: 'mittel' },
            { key: '4' as const, label: '4 · Gut', sub: 'sicher' },
            { key: '5' as const, label: '5 · Sofort', sub: 'fast-track' },
          ],
    },
    decks: {
      title: isEn ? 'My Decks' : 'Meine Decks',
      summary: (d: number, c: number) =>
        isEn
          ? `${d} decks · ${c} total cards`
          : `${d} Decks · ${c} Karten insgesamt`,
      newDeck: isEn ? 'New Deck' : 'Neues Deck',
      allFilter: isEn ? 'All' : 'Alle',
      vocabTag: isEn ? 'Vocab' : 'Vokabeln',
      writingTag: isEn ? 'Writing' : 'Schreiben',
      listeningTag: isEn ? 'Listening' : 'Hören',
      cardsLabel: isEn ? 'cards' : 'Karten',
      learnedPct: (p: number) => (isEn ? `${p}% learned` : `${p}% gelernt`),
      studyBtn: isEn ? 'Study' : 'Lernen',
      cardBtn: isEn ? 'Card' : 'Karte',
      createDeckTitle: isEn ? 'Create New Deck' : 'Neues Deck erstellen',
      deckNameLabel: isEn ? 'Deck Name *' : 'Deck-Name *',
      deckNamePlaceholder: isEn ? 'e.g. Food & Restaurant' : 'z.B. Essen & Restaurant',
      categoryLabel: isEn ? 'Category' : 'Kategorie',
      themeLabel: isEn ? 'Color Theme' : 'Farbthema',
      stickerLabel: isEn ? 'Choose Sticker Mascot' : 'Sticker-Maskottchen wählen',
      cancel: isEn ? 'Cancel' : 'Abbrechen',
      saveDeck: isEn ? 'Save Deck' : 'Deck speichern',
      addCardTitle: isEn ? 'Add New Card' : 'Neue Karte hinzufügen',
      hanziLabel: isEn
        ? 'Simplified Chinese (Hanzi) *'
        : 'Vereinfachtes Chinesisch (Hanzi) *',
      pinyinLabel: isEn ? 'Pinyin (with tone marks)' : 'Pinyin (mit Tonzeichen)',
      englishMeaningLabel: isEn
        ? 'English Meaning *'
        : 'Englische Bedeutung *',
      germanMeaningLabel: isEn
        ? 'German Meaning (optional secondary)'
        : 'Deutsche Bedeutung (optional)',
      modeLabel: isEn ? 'Study Mode' : 'Lernmodus',
      grammarLabel: isEn ? 'Part of Speech / Note' : 'Wortart / Hinweis',
      addCardBtn: isEn ? 'Add Card' : 'Karte hinzufügen',
      backToDecks: isEn ? 'Back to Decks' : 'Zurück zu Decks',
      openDeckBtn: isEn ? 'Open Deck' : 'Deck öffnen',
      startStudying: isEn ? 'Start Studying' : 'Lernen starten',
      studyDirectionTitle: isEn ? 'Study Direction' : 'Lernrichtung',
      dirZhEnLabel: '中文 → English',
      dirZhEnHint: isEn
        ? 'Chinese front · recall meaning'
        : 'Chinesisch vorn · Bedeutung abrufen',
      dirEnZhLabel: 'English → 中文',
      dirEnZhHint: isEn
        ? 'English front · recall Chinese'
        : 'Englisch vorn · Chinesisch abrufen',
      studyModeTitle: isEn ? 'Study Mode' : 'Lernmodus',
      allModesOpt: isEn ? 'All Modes' : 'Alle Modi',
      cardsPreviewTitle: isEn ? 'Cards in this Deck' : 'Karten in diesem Deck',
      searchCardsPlaceholder: isEn
        ? 'Search Hanzi, Pinyin, or English...'
        : 'Suche Hanzi, Pinyin oder Englisch...',
      learnedBadge: isEn ? 'Learned' : 'Gelernt',
      noMatchingCards: isEn
        ? 'No cards match your search.'
        : 'Keine Karten passen zur Suche.',
      showMoreCards: (remaining: number) =>
        isEn ? `Show more (${remaining} left)` : `Mehr anzeigen (${remaining} übrig)`,
      showingCount: (shown: number, total: number) =>
        isEn ? `Showing ${shown} of ${total}` : `${shown} von ${total} angezeigt`,
      masteryLabel: (p: number) => (isEn ? `${p}% mastery` : `${p}% gemeistert`),
    },
    progress: {
      title: isEn ? 'Progress' : 'Fortschritt',
      subtitle: isEn
        ? 'Your current study streak, accuracy and practiced cards'
        : 'Deine aktuelle Lernserie, Genauigkeit und geübte Karten',
      daySingular: isEn ? 'Day' : 'Tag',
      dayPlural: isEn ? 'Days' : 'Tage',
      streakLabel: isEn ? 'Study Streak' : 'Lernserie',
      cardsLearned: isEn ? 'Cards Learned' : 'Karten gelernt',
      cardsPracticed: isEn ? 'Cards Practiced' : 'Karten geübt',
      confidentSub: (n: number) =>
        isEn ? `${n} confident` : `${n} sicher`,
      accuracy: isEn ? 'Weekly Accuracy' : 'Wochen-Genauigkeit',
      weeklyActivity: isEn ? '4-Week Activity' : '4-Wochen-Aktivität',
      lessLabel: isEn ? 'Less' : 'Weniger',
      moreLabel: isEn ? 'More' : 'Mehr',
      reviewsWord: (n: number) =>
        isEn
          ? `${n} ${n === 1 ? 'review' : 'reviews'}`
          : `${n} ${n === 1 ? 'Antwort' : 'Antworten'}`,
      weekdays: isEn
        ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
        : ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
      correctWord: isEn ? 'Correct' : 'Richtig',
      learnedToday: isEn ? 'Studied Today' : 'Heute gelernt',
      wrongToday: isEn ? 'Wrong' : 'Falsch',
      confidenceBreakdownTitle: isEn
        ? 'Confidence Ratings Breakdown'
        : 'Übersicht der Vertrauensstufen',
      totalRatingsLogged: (n: number) =>
        isEn
          ? `${n} ${n === 1 ? 'rating' : 'ratings'} logged`
          : `${n} ${n === 1 ? 'Bewertung' : 'Bewertungen'} erfasst`,
      tierCardsCount: (n: number) =>
        isEn ? `${n} ${n === 1 ? 'card' : 'cards'}` : `${n} ${n === 1 ? 'Karte' : 'Karten'}`,
      tierTapsLogged: (n: number) =>
        isEn ? `${n} logged` : `${n}× gewählt`,
      newUnseenLabel: isEn ? 'New / Unseen' : 'Neu / Ungesehen',
      ratingTiers: isEn
        ? [
            { key: '1' as const, label: '1 · Again' },
            { key: '2' as const, label: '2 · Hard' },
            { key: '3' as const, label: '3 · Okay' },
            { key: '4' as const, label: '4 · Good' },
            { key: '5' as const, label: '5 · Easy' },
          ]
        : [
            { key: '1' as const, label: '1 · Nochmal' },
            { key: '2' as const, label: '2 · Schwer' },
            { key: '3' as const, label: '3 · Geht' },
            { key: '4' as const, label: '4 · Gut' },
            { key: '5' as const, label: '5 · Sofort' },
          ],
      byMode: isEn ? 'Progress by Mode' : 'Fortschritt nach Lernmodus',
      byDeck: isEn ? 'Progress by Deck' : 'Fortschritt nach Deck',
      vocab: isEn ? 'Vocab' : 'Vokabeln',
      writing: isEn ? 'Writing' : 'Schreibübung',
      listening: isEn ? 'Listening' : 'Hörübung',
      practicedSummary: (p: number, c: number, total: number) =>
        isEn
          ? `${p} practiced · ${c} confident of ${total} cards.`
          : `${p} geübt · ${c} sicher von ${total} Karten.`,
      masteredSummary: (l: number, t: number) =>
        isEn
          ? `${l} of ${t} cards mastered.`
          : `${l} von ${t} Karten erfolgreich gemeistert.`,
    },
    settings: {
      title: isEn ? 'Settings' : 'Einstellungen',
      subtitle: isEn
        ? 'Adjust UI language, default direction, active modes and appearance'
        : 'App-Sprache, Standard-Lernrichtung, Kartentypen und Darstellung anpassen',
      uiLangTitle: isEn ? 'App UI Language' : 'App-Sprache (Oberfläche)',
      uiLangDesc: isEn
        ? 'Switches menus and buttons — flashcards stay English ↔ Chinese primary (with optional German)'
        : 'Ändert Menüs & Buttons — Lernkarten bleiben Englisch ↔ Chinesisch primär (Deutsch sekundär)',
      directionTitle: isEn ? 'Card Direction (Default)' : 'Kartenrichtung (Standard)',
      directionDesc: isEn
        ? 'Starting direction for vocab cards. You can also flip anytime while studying.'
        : 'Startrichtung für Vokabelkarten. Ein manueller Richtungswechsel beim Lernen bleibt jederzeit möglich.',
      dirZhEn: isEn ? 'Chinese → English' : 'Chinesisch → Englisch',
      dirEnZh: isEn ? 'English → Chinese' : 'Englisch → Chinesisch',
      modesTitle: isEn ? 'Enabled Study Modes' : 'Aktivierte Lernmodi',
      modesDesc: isEn
        ? 'Choose which card types appear in mixed mode ("All Modes")'
        : 'Wähle, welche Kartentypen im gemischten Modus („Alle Modi“) abgefragt werden',
      modeVocab: isEn ? 'Vocab' : 'Vokabeln',
      modeVocabDesc: isEn
        ? 'Characters, Pinyin & English meaning (German secondary)'
        : 'Schriftzeichen, Pinyin & englische Bedeutung (Deutsch sekundär)',
      modeWriting: isEn ? 'Writing' : 'Schreiben',
      modeWritingDesc: isEn
        ? 'Type simplified characters from English prompt'
        : 'Vereinfachte Schriftzeichen nach englischer Vorgabe eingeben',
      modeListening: isEn ? 'Listening' : 'Hören',
      modeListeningDesc: isEn
        ? 'Understand spoken Mandarin sentences (English primary)'
        : 'Gesprochenes Mandarin verstehen (Englisch primär)',
      pinyinTitle: isEn ? 'Show Pinyin' : 'Pinyin-Anzeige',
      pinyinDesc: isEn
        ? 'Display Pinyin pronunciation aid on vocab cards'
        : 'Zeige Pinyin als Aussprachehilfe auf Vokabelkarten',
      pinyinOn: isEn ? 'Pinyin visible (píngguǒ)' : 'Pinyin sichtbar (píngguǒ)',
      pinyinOff: isEn ? 'Characters only (苹果)' : 'Nur Schriftzeichen (苹果)',
      accentTitle: isEn ? 'Color Accent' : 'Farbakzent',
      accentDesc: isEn ? 'Soft pastel stationery theme' : 'Sanftes Pastell-Farbschema',
      profileNote: isEn
        ? 'Flashcards: English ↔ Simplified Chinese (Mandarin) · German secondary'
        : 'Sprachprofil: Englisch ↔ Vereinfachtes Chinesisch (Deutsch sekundär)',
      resetBtn: isEn ? 'Hold to Reset Demo Data' : 'Halten: Beispieldaten zurücksetzen',
      resetHolding: isEn ? 'Keep holding to reset…' : 'Weiter halten zum Zurücksetzen…',
      resetConfirmKey: isEn ? 'Press Enter again to confirm' : 'Erneut drücken zum Bestätigen',
      resetDone: isEn ? 'Demo Data Restored ✓' : 'Beispieldaten wiederhergestellt ✓',
    },
    placement: {
      title: isEn
        ? 'Placement Test · Cantonese → Mandarin'
        : 'Einstufungstest · Kantonesisch → Mandarin',
      subtitle: isEn
        ? 'Skip what you know and focus on Mandarin differences'
        : 'Wir überspringen Bekanntes und fokussieren Mandarin-Unterschiede',
      question: isEn ? 'Question' : 'Frage',
      reading: isEn ? 'Reading' : 'Lesen',
      listening: isEn ? 'Listening' : 'Hören',
      traditional: isEn ? 'Traditional:' : 'Traditionell:',
      listenBtn: isEn ? 'Listen to Mandarin' : 'Mandarin anhören',
      listenPrompt: isEn
        ? 'Listen to the Mandarin word and choose its English meaning'
        : 'Höre das Mandarin-Wort und wähle die englische Bedeutung',
      skipUnknown: isEn
        ? "I don't know this yet / skip"
        : 'Kenne ich noch nicht / überspringen',
      resultLabel: isEn ? 'Your Result' : 'Dein Ergebnis',
      recommendedStart: (lvl: number) =>
        isEn ? `Recommended Start: HSK ${lvl}` : `Start-Empfehlung: HSK ${lvl}`,
      breakdown: (rAcc: number, rLvl: number, lAcc: number, lLvl: number) =>
        isEn
          ? `Reading: ${rAcc}% (HSK ${rLvl}) · Listening: ${lAcc}% (HSK ${lLvl})`
          : `Lesen: ${rAcc}% (HSK ${rLvl}) · Hören: ${lAcc}% (HSK ${lLvl})`,
      calibrationNote: isEn
        ? 'Familiar cognates below your level are fast-tracked — Cantonese divergences (e.g. 吃, 喝, 看, 走, 没有) stay active.'
        : 'Vertraute Kognate unterhalb deines Niveaus werden beschleunigt — kantonesische Unterschiede (z. B. 吃, 喝, 看, 走, 没有) bleiben aktiv im Fokus.',
      applyBtn: isEn
        ? 'Calibrate Plan & Start'
        : 'Lernplan kalibrieren & loslegen',
    },
  };
}
