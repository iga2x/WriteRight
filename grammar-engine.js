// WriteRight — Grammar Detection & Post-Processing Engine
// Works both in Chrome content scripts (globalThis.WriteRightEngine) and Node.js (module.exports).
// Uses LanguageTool results as baseline and layers deterministic contextual, phrase-level,
// deduplication, overlap-resolution, and validation logic on top — without mutating user text.
((root) => {
  'use strict';

  const CAT_PRIORITY = { correctness: 4, clarity: 3, engagement: 2, delivery: 1 };
  const SCOPE_PRIORITY = { sentence: 3, phrase: 2, word: 1 };

  // Optional offline spell-checker (loaded via manifest in Chrome or require() in Node.js)
  function getSpellEngine() {
    if (root && root.WriteRightSpell) return root.WriteRightSpell;
    if (typeof require === 'function') {
      try {
        return require('./spell-engine.js');
      } catch { /* spell-engine.js optional */ }
    }
    return null;
  }

  function getDictionaryEngine() {
    if (root && root.WriteRightDictionary) return root.WriteRightDictionary;
    if (typeof require === 'function') {
      try {
        return require('./personal-dictionary.js');
      } catch { /* personal-dictionary.js optional */ }
    }
    return null;
  }

  // ----------------------------------------------------------------- helpers
  function safeStr(val, fallback = '') {
    if (val == null) return fallback;
    const s = String(val);
    if (s === 'null' || s === 'undefined') return fallback;
    return s;
  }

  function preserveCase(source, replacement) {
    if (!source || !replacement) return replacement;
    if (source === source.toUpperCase() && /[A-Z]/.test(source)) {
      return replacement.toUpperCase();
    }
    if (source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()) {
      return replacement[0].toUpperCase() + replacement.slice(1);
    }
    return replacement[0].toLowerCase() + replacement.slice(1);
  }

  // ----------------------------------------------------------- categorization
  const DELIVERY_CATS = new Set([
    'COLLOQUIALISMS', 'NONSTANDARD_PHRASES', 'FORMALITY', 'TONE',
    'POLITENESS', 'REGISTER', 'GENDER_NEUTRALITY', 'INCLUSIVE_LANGUAGE',
    'SLANG', 'PROFANITY',
  ]);
  const CLARITY_CATS = new Set([
    'REDUNDANCY', 'PLAIN_ENGLISH', 'WORDINESS', 'PASSIVE_VOICE',
    'CONCISENESS', 'SIMPLIFICATION', 'JARGON', 'READABILITY', 'WORDY',
  ]);
  const ENGAGEMENT_CATS = new Set([
    'STYLE', 'REPETITIONS_STYLE', 'CREATIVE_WRITING', 'CLICHES',
    'VOCABULARY', 'VARIETY', 'IDIOM', 'AMERICAN_ENGLISH_STYLE',
    'BRITISH_ENGLISH_STYLE',
  ]);
  const CORRECTNESS_CATS = new Set([
    'TYPOS', 'GRAMMAR', 'CASING', 'CAPITALIZATION', 'CONFUSED_WORDS',
    'COMMONLY_CONFUSED_WORDS', 'PUNCTUATION', 'TYPOGRAPHY', 'COMPOUNDING',
    'SEMANTICS', 'WHITESPACE',
  ]);

  function categorizeMatch(raw) {
    if (!raw || typeof raw !== 'object') return 'correctness';
    const rule = raw.rule || {};
    const type = safeStr(rule.issueType).toLowerCase();
    const cat = safeStr(rule.category && rule.category.id).toUpperCase();
    const ruleId = safeStr(rule.id).toUpperCase();

    // Explicit category IDs checked BEFORE generic issueType so clarity/delivery/engagement
    // rules that happen to carry issueType='grammar' are not misclassified.
    if (DELIVERY_CATS.has(cat) || type === 'register' || type === 'locale-violation') {
      return 'delivery';
    }
    if (CLARITY_CATS.has(cat) || /PASSIVE_VOICE|REDUNDAN|WORDINESS/.test(ruleId)) {
      return 'clarity';
    }
    if (ENGAGEMENT_CATS.has(cat) || type === 'style') {
      return 'engagement';
    }
    if (
      CORRECTNESS_CATS.has(cat) ||
      type === 'misspelling' ||
      type === 'grammar' ||
      type === 'typographical' ||
      type === 'whitespace' ||
      type === 'duplication'
    ) {
      return 'correctness';
    }
    return 'correctness';
  }

  // ------------------------------------------------ false whitespace filter
  function isFalseWhitespaceMatch(match, text) {
    if (!match || typeof text !== 'string') return true;
    const ruleId = safeStr(match.ruleId).toUpperCase();
    const isWsRule =
      ruleId === 'WHITESPACE_RULE' ||
      ruleId === 'CONSECUTIVE_SPACES' ||
      (match.issueType === 'whitespace' && /^\s+$/.test(match.errorText));

    if (!isWsRule) return false;

    const { offset, length, errorText } = match;
    // Empty or single-char whitespace should not be flagged as repeated whitespace
    if (!errorText || errorText.length <= 1) return true;
    // Leading or trailing whitespace at text boundaries (common in HTML/contenteditable)
    if (offset === 0 || offset + length >= text.length) return true;
    // Whitespace touching or containing newlines (formatting indentation / block boundaries)
    if (/[\r\n]/.test(errorText)) return true;
    const prevChar = text[offset - 1];
    const nextChar = text[offset + length];
    if (prevChar === '\n' || prevChar === '\r' || nextChar === '\n' || nextChar === '\r') {
      return true;
    }
    return false;
  }

  // -------------------------------------------------- sentence segmentation
  // Splits text into sentences while preserving exact start/end offsets in original text.
  function splitSentences(text) {
    const sentences = [];
    const re = /[^.!?\n]+(?:[.!?]+|\n|$)/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (!m[0]) break;
      sentences.push({ text: m[0], start: m.index, end: m.index + m[0].length });
    }
    return sentences;
  }

  // ---------------------------------------- contextual & phrase-level rules
  const PAST_TIME_RE =
    /\b(yesterday|last\s+(?:night|week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:an?\s+hour|\d+\s+(?:minutes?|hours?|days?|weeks?|months?|years?))\s+ago|earlier\s+today|the\s+other\s+day)\b/i;

  const GERUND_TO_PAST = {
    going: 'went',
    coming: 'came',
    running: 'ran',
    eating: 'ate',
    taking: 'took',
    making: 'made',
    seeing: 'saw',
    doing: 'did',
    buying: 'bought',
    saying: 'said',
    giving: 'gave',
    getting: 'got',
    leaving: 'left',
    bringing: 'brought',
    thinking: 'thought',
    writing: 'wrote',
    driving: 'drove',
    speaking: 'spoke',
    walking: 'walked',
    working: 'worked',
    playing: 'played',
    trying: 'tried',
    visiting: 'visited',
    meeting: 'met',
    planning: 'planned',
    staying: 'stayed',
    talking: 'talked',
    looking: 'looked',
  };

  const UNCOUNTABLE_MAP = {
    informations: 'information',
    advices: 'advice',
    equipments: 'equipment',
    furnitures: 'furniture',
    luggages: 'luggage',
    baggages: 'baggage',
    knowledges: 'knowledge',
    evidences: 'evidence',
    feedbacks: 'feedback',
    homeworks: 'homework',
    softwares: 'software',
    hardwares: 'hardware',
    researches: 'research',
  };

  const PLURAL_TO_SINGULAR_VERB = {
    are: 'is',
    were: 'was',
    have: 'has',
  };

  const SINGULAR_TO_PLURAL_VERB = {
    was: 'were',
    is: 'are',
    has: 'have',
    were: 'were',
    are: 'are',
    have: 'have',
  };

  const COMPOUND_SUBJECT_PAIRS = {
    'me|him': 'he and I',
    'him|me': 'he and I',
    'me|her': 'she and I',
    'her|me': 'she and I',
    'me|them': 'they and I',
    'them|me': 'they and I',
    'him|her': 'he and she',
    'her|him': 'she and he',
    'us|them': 'we and they',
    'them|us': 'they and we',
  };

  const THIRD_PERSON_VERBS = {
    go: 'goes', do: 'does', have: 'has', like: 'likes', love: 'loves', want: 'wants',
    need: 'needs', play: 'plays', work: 'works', walk: 'walks', run: 'runs', eat: 'eats',
    read: 'reads', write: 'writes', live: 'lives', know: 'knows', think: 'thinks',
    make: 'makes', take: 'takes', come: 'comes', see: 'sees', say: 'says', get: 'gets',
    give: 'gives', use: 'uses', find: 'finds', tell: 'tells', ask: 'asks', try: 'tries',
    leave: 'leaves', call: 'calls', keep: 'keeps', feel: 'feels', seem: 'seems',
    help: 'helps', talk: 'talks', turn: 'turns', start: 'starts', show: 'shows',
    hear: 'hears', move: 'moves', believe: 'believes', bring: 'brings', happen: 'happens',
    sit: 'sits', stand: 'stands', lose: 'loses', pay: 'pays', meet: 'meets',
    learn: 'learns', change: 'changes', watch: 'watches', follow: 'follows',
    stop: 'stops', create: 'creates', speak: 'speaks', spend: 'spends', grow: 'grows',
    open: 'opens', buy: 'buys', wait: 'waits', send: 'sends', build: 'builds',
    stay: 'stays', fall: 'falls', reach: 'reaches', study: 'studies', carry: 'carries',
  };

  const AUX_BEFORE_SUBJECT_RE = /\b(does|did|do|will|would|can|could|may|might|must|shall|should|let|make|made|help|helped|watch|watched|saw|heard|felt)\s*$/i;
  const SILENT_H_WORDS = new Set(['hour', 'hours', 'honest', 'honestly', 'honor', 'honors', 'honour', 'honourable', 'honorable', 'heir', 'heirs', 'heiress', 'herb', 'herbal']);
  const CONSONANT_SOUND_VOWELS_RE = /^(?:uni[a-z]+|use[a-z]*|usu[a-z]+|utensil|utility|eu[a-z]+|one|once|ouija)$/i;

  function makeLocalMatch({ offset, length, text, replacement, replacements, title, message, ruleId, scope, category = 'correctness', isSpelling = false, issueType, confidence, ambiguous }) {
    const errorText = text.slice(offset, offset + length);
    const repList = Array.isArray(replacements)
      ? replacements.filter((r) => typeof r === 'string' && r !== errorText)
      : (typeof replacement === 'string' && replacement !== errorText ? [replacement] : []);
    if (!errorText || !repList.length) return null;
    return {
      offset,
      length,
      errorText,
      message,
      title,
      replacements: repList,
      category,
      ruleId,
      isSpelling: !!isSpelling,
      issueType: issueType || (isSpelling ? 'misspelling' : 'grammar'),
      scope,
      confidence,
      ambiguous: !!ambiguous,
      source: 'local',
    };
  }

  const PAST_TO_BASE_INF = {
    returned: 'return',
    went: 'go',
    came: 'come',
    saw: 'see',
    took: 'take',
    ate: 'eat',
    wrote: 'write',
    drove: 'drive',
    gave: 'give',
    did: 'do',
    bought: 'buy',
    finished: 'finish',
    started: 'start',
    worked: 'work',
    played: 'play',
    walked: 'walk',
    talked: 'talk',
    called: 'call',
    helped: 'help',
    tried: 'try',
    visited: 'visit',
    met: 'meet',
    sent: 'send',
    made: 'make',
    got: 'get',
    left: 'leave',
    brought: 'bring',
    thought: 'think',
    spoke: 'speak',
    told: 'tell',
    found: 'find',
    kept: 'keep',
    knew: 'know',
    ran: 'run',
  };

  const COMMON_SPELLING_MAP = {
    libary: 'library',
    tomorow: 'tomorrow',
    recieved: 'received',
    sentense: 'sentence',
    definately: 'definitely',
    seperate: 'separate',
    occured: 'occurred',
    untill: 'until',
    becuase: 'because',
    teh: 'the',
    thier: 'their',
    alot: 'a lot',
  };

  function detectContextualErrors(text) {
    if (typeof text !== 'string' || text.trim().length < 3) return [];
    const results = [];
    const sentences = splitSentences(text);

    for (const sent of sentences) {
      const sText = sent.text;
      const base = sent.start;
      const hasPastMarker = PAST_TIME_RE.test(sText);

      // Rule 1: "Their/There + <V-ing>" in subject position (with past-tense harmonization)
      // Example: "Their going to the store yesterday." -> "They went to the store yesterday."
      // Example: "Their going to the store tomorrow." -> "They're going to the store tomorrow."
      const theirVerbRe = /(?:^\s*|(?:,|;|:|\band|\bbut|\bso)\s+)(their|there)\s+([a-z]+ing)\b/gi;
      let m;
      while ((m = theirVerbRe.exec(sText)) !== null) {
        const fullPrefixLen = m[0].length - (m[1].length + 1 + m[2].length);
        // Find exact start of m[1] inside m[0]
        const phraseStartInSent = m.index + m[0].toLowerCase().lastIndexOf(m[1].toLowerCase());
        const gerund = m[2].toLowerCase();
        const phraseText = sText.slice(phraseStartInSent, m.index + m[0].length);
        const offset = base + phraseStartInSent;
        const length = phraseText.length;

        if (hasPastMarker && GERUND_TO_PAST[gerund]) {
          const pastVerb = GERUND_TO_PAST[gerund];
          const replacement = preserveCase(m[1], 'they') + ' ' + pastVerb;
          const item = makeLocalMatch({
            offset,
            length,
            text,
            replacement,
            title: 'Pronoun & verb tense',
            message: `Use "${replacement}" to match the past-time context in this sentence.`,
            ruleId: 'WR_THEIR_PAST_TENSE',
            scope: 'phrase',
          });
          if (item) results.push(item);
        } else if (m[1].toLowerCase() === 'their' && GERUND_TO_PAST[gerund]) {
          const replacement = preserveCase(m[1], "they're") + ' ' + m[2];
          const item = makeLocalMatch({
            offset,
            length,
            text,
            replacement,
            title: 'Confused pronoun',
            message: `Did you mean "${replacement}" (contraction of "they are")?`,
            ruleId: 'WR_THEIR_PROGRESSIVE',
            scope: 'phrase',
          });
          if (item) results.push(item);
        }
        void fullPrefixLen;
      }

      // Rule 2: Compound object pronouns in subject position + verb agreement
      // Example: "Me and him was planning to visit Japan." -> "He and I were planning to visit Japan."
      const compoundRe = /(?:^\s*|(?:,|;|:|\band|\bbut|\bso|\bthat)\s+)(me|him|her|us|them)\s+and\s+(me|him|her|us|them)\s+(was|is|has|were|are|have)\b/gi;
      while ((m = compoundRe.exec(sText)) !== null) {
        const p1 = m[1].toLowerCase();
        const p2 = m[2].toLowerCase();
        const verb = m[3].toLowerCase();
        const key = `${p1}|${p2}`;
        const subjectFixed = COMPOUND_SUBJECT_PAIRS[key];
        if (!subjectFixed) continue;

        const phraseStartInSent = m.index + m[0].toLowerCase().lastIndexOf(m[1].toLowerCase());
        const offset = base + phraseStartInSent;
        const length = (m.index + m[0].length) - phraseStartInSent;
        const pluralVerb = SINGULAR_TO_PLURAL_VERB[verb] || verb;
        const replacement = preserveCase(m[1], subjectFixed) + ' ' + pluralVerb;

        const item = makeLocalMatch({
          offset,
          length,
          text,
          replacement,
          title: 'Pronoun case & subject-verb agreement',
          message: `Use subject pronouns and a plural verb: "${replacement}".`,
          ruleId: 'WR_COMPOUND_SUBJECT_AGREEMENT',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 3: Subject-verb agreement — singular subject + "don't"
      // Example: "She don't know what happened." -> "She doesn't know what happened."
      const sheDontRe = /\b(he|she|it)\s+(don['’]t)\b/gi;
      while ((m = sheDontRe.exec(sText)) !== null) {
        const offset = base + m.index;
        const length = m[0].length;
        const replacement = `${m[1]} doesn't`;
        const item = makeLocalMatch({
          offset,
          length,
          text,
          replacement,
          title: 'Subject-verb agreement',
          message: `With "${m[1]}", use "doesn't" instead of "don't".`,
          ruleId: 'WR_SVA_SINGULAR_DONT',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 4: Subject-verb agreement — plural/first-person subject + "doesn't"
      // Example: "We doesn't have enough time." -> "We don't have enough time."
      const weDoesntRe = /\b(i|we|you|they)\s+(doesn['’]t)\b/gi;
      while ((m = weDoesntRe.exec(sText)) !== null) {
        const offset = base + m.index;
        const length = m[0].length;
        const subj = m[1].toLowerCase() === 'i' ? 'I' : m[1];
        const replacement = `${subj} don't`;
        const item = makeLocalMatch({
          offset,
          length,
          text,
          replacement,
          title: 'Subject-verb agreement',
          message: `With "${subj}", use "don't" instead of "doesn't".`,
          ruleId: 'WR_SVA_PLURAL_DOESNT',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 5: Subject-verb agreement — "I/We/They/You has" -> "I/We/They/You have"
      // Example: "I has been working here for three years." -> "I have been working here for three years."
      const pluralHasRe = /\b(i|we|you|they)\s+(has)\b/gi;
      while ((m = pluralHasRe.exec(sText)) !== null) {
        const offset = base + m.index;
        const length = m[0].length;
        const subj = m[1].toLowerCase() === 'i' ? 'I' : m[1];
        const replacement = `${subj} have`;
        const item = makeLocalMatch({
          offset,
          length,
          text,
          replacement,
          title: 'Subject-verb agreement',
          message: `With "${subj}", use "have" instead of "has".`,
          ruleId: 'WR_SVA_PLURAL_HAS',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 6: Subject-verb agreement — "We/They/You is/was" and "I is"
      const pluralBeRe = /\b(we|you|they)\s+(is|was)\b/gi;
      while ((m = pluralBeRe.exec(sText)) !== null) {
        const offset = base + m.index;
        const length = m[0].length;
        const verbFixed = m[2].toLowerCase() === 'is' ? 'are' : 'were';
        const replacement = `${m[1]} ${verbFixed}`;
        const item = makeLocalMatch({
          offset,
          length,
          text,
          replacement,
          title: 'Subject-verb agreement',
          message: `With "${m[1]}", use "${verbFixed}" instead of "${m[2]}".`,
          ruleId: 'WR_SVA_PLURAL_BE',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      const iIsRe = /\bI\s+(is)\b/g;
      while ((m = iIsRe.exec(sText)) !== null) {
        const offset = base + m.index;
        const length = m[0].length;
        const item = makeLocalMatch({
          offset,
          length,
          text,
          replacement: 'I am',
          title: 'Subject-verb agreement',
          message: 'With "I", use "am" instead of "is".',
          ruleId: 'WR_SVA_I_IS',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 7: Uncountable pluralized nouns + plural verb agreement
      // Example: "The informations are incorrect." -> "The information is incorrect."
      const uncountableVerbRe =
        /\b(informations|advices|equipments|furnitures|luggages|baggages|knowledges|evidences|feedbacks|homeworks|softwares|hardwares|researches)\s+(are|were|have)\b/gi;
      while ((m = uncountableVerbRe.exec(sText)) !== null) {
        const nounLower = m[1].toLowerCase();
        const verbLower = m[2].toLowerCase();
        const fixedNoun = preserveCase(m[1], UNCOUNTABLE_MAP[nounLower]);
        const fixedVerb = PLURAL_TO_SINGULAR_VERB[verbLower];
        const replacement = `${fixedNoun} ${fixedVerb}`;
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement,
          title: 'Uncountable noun & verb agreement',
          message: `"${fixedNoun}" is uncountable and takes the singular verb "${fixedVerb}".`,
          ruleId: 'WR_UNCOUNTABLE_AGREEMENT',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 8: Standalone uncountable pluralized noun (when not already covered by Rule 7)
      const uncountableSoloRe =
        /\b(informations|advices|equipments|furnitures|luggages|baggages|knowledges|evidences|feedbacks|homeworks|softwares|hardwares|researches)\b/gi;
      while ((m = uncountableSoloRe.exec(sText)) !== null) {
        const nounLower = m[1].toLowerCase();
        const fixedNoun = preserveCase(m[1], UNCOUNTABLE_MAP[nounLower]);
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement: fixedNoun,
          title: 'Uncountable noun',
          message: `"${fixedNoun}" is an uncountable noun and does not take a plural "-s".`,
          ruleId: 'WR_UNCOUNTABLE_NOUN',
          scope: 'word',
        });
        if (item) results.push(item);
      }

      // Rule 9: Punctuation — space before punctuation (",", ".", ";", ":", "!", "?")
      // Avoid matching ellipsis or spaces inside/after newlines
      const spaceBeforePunctRe = /([^\s\n])[ \t]+([,.;:!?])(?=\s|$)/g;
      while ((m = spaceBeforePunctRe.exec(sText)) !== null) {
        // Don't touch ellipsis like "word ..."
        const punctPos = m.index + m[0].length - 1;
        if (m[2] === '.' && sText[punctPos + 1] === '.') continue;
        const offset = base + m.index + 1;
        const length = m[0].length - 1;
        const item = makeLocalMatch({
          offset,
          length,
          text,
          replacement: m[2],
          title: 'Punctuation spacing',
          message: `Remove the extra space before "${m[2]}".`,
          ruleId: 'WR_SPACE_BEFORE_PUNCT',
          scope: 'word',
        });
        if (item) results.push(item);
      }

      // Rule 10: Punctuation — repeated punctuation (e.g. ",," or ".." not "...")
      const dupPunctRe = /(,{2,}|;{2,}|(?<!\.)\.\.(?!\.))/g;
      while ((m = dupPunctRe.exec(sText)) !== null) {
        const offset = base + m.index;
        const length = m[0].length;
        const item = makeLocalMatch({
          offset,
          length,
          text,
          replacement: m[0][0],
          title: 'Repeated punctuation',
          message: `Remove the repeated "${m[0][0]}" punctuation mark.`,
          ruleId: 'WR_REPEATED_PUNCT',
          scope: 'word',
          issueType: 'typographical',
        });
        if (item) results.push(item);
      }

      // Rule 11: Infinitive verb form — "to + past-tense verb" (e.g. "to returned" -> "to return")
      const infPastRe = /\bto\s+([a-z]+)\b/gi;
      while ((m = infPastRe.exec(sText)) !== null) {
        const baseVerb = PAST_TO_BASE_INF[m[1].toLowerCase()];
        if (!baseVerb) continue;
        const replacement = `${m[0].slice(0, 2)} ${preserveCase(m[1], baseVerb)}`;
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement,
          title: 'Infinitive verb form',
          message: `After "to", use the base form "${baseVerb}" instead of "${m[1]}".`,
          ruleId: 'WR_TO_INFINITIVE',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 12: High-confidence common misspellings & "alot" -> "a lot"
      const spellRe = /\b(libary|tomorow|recieved|sentense|definately|seperate|occured|untill|becuase|teh|thier|alot)\b/gi;
      while ((m = spellRe.exec(sText)) !== null) {
        const lower = m[1].toLowerCase();
        const fixed = preserveCase(m[1], COMMON_SPELLING_MAP[lower]);
        const isAlot = lower === 'alot';
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement: fixed,
          title: isAlot ? 'Commonly confused word' : 'Spelling',
          message: isAlot ? 'Use two words: "a lot".' : `Possible spelling mistake. Did you mean "${fixed}"?`,
          ruleId: isAlot ? 'WR_ALOT' : 'WR_COMMON_SPELLING',
          scope: 'word',
          isSpelling: !isAlot,
        });
        if (item) results.push(item);
      }

      // Rule 13: Standalone lowercase pronoun "i" -> "I" (avoiding abbreviations like "i.e.")
      const lowerIRe = /(?<![a-zA-Z0-9_.'’-])i(?![a-zA-Z0-9_.'’-])/g;
      while ((m = lowerIRe.exec(sText)) !== null) {
        const item = makeLocalMatch({
          offset: base + m.index,
          length: 1,
          text,
          replacement: 'I',
          title: 'Capitalization',
          message: 'The pronoun "I" should always be capitalized.',
          ruleId: 'WR_CAPITALIZE_I',
          scope: 'word',
        });
        if (item) results.push(item);
      }

      // Rule 14: Time formatting — "5pm" / "9am" -> "5 PM" / "9 AM"
      const timeRe = /\b(1[0-2]|[1-9])(am|pm)\b/gi;
      while ((m = timeRe.exec(sText)) !== null) {
        const replacement = `${m[1]} ${m[2].toUpperCase()}`;
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement,
          title: 'Time formatting',
          message: `Format time with a space and uppercase meridiem: "${replacement}".`,
          ruleId: 'WR_TIME_FORMAT',
          scope: 'word',
          category: 'clarity',
          issueType: 'typographical',
        });
        if (item) results.push(item);
      }

      // Rule 15: Nonstandard "irregardless" -> "regardless" (Delivery)
      const irregardlessRe = /\birregardless\b/gi;
      while ((m = irregardlessRe.exec(sText)) !== null) {
        const replacement = preserveCase(m[0], 'regardless');
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement,
          title: 'Nonstandard word',
          message: `"${m[0]}" is nonstandard; use "${replacement}" instead.`,
          ruleId: 'WR_IRREGARDLESS',
          scope: 'word',
          category: 'delivery',
          issueType: 'register',
        });
        if (item) results.push(item);
      }

      // Rule 16: Contextual confused word — "the/bad/good/... whether" -> "... weather"
      const whetherRe = /\b(the|this|bad|good|cold|warm|hot|nice|terrible|great|awful|rainy|sunny)\s+whether\b/gi;
      while ((m = whetherRe.exec(sText)) !== null) {
        const replacement = `${m[1]} weather`;
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement,
          title: 'Confused word',
          message: 'Use "weather" (climate/conditions) instead of "whether" (conjunction).',
          ruleId: 'WR_WHETHER_WEATHER',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 17: Accidental repeated function word (e.g. "the the" -> "the")
      const repeatWordRe = /\b(the|a|an|to|in|on|at|of|for|and|is|are|was|were|it|that)\s+\1\b/gi;
      while ((m = repeatWordRe.exec(sText)) !== null) {
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement: m[1],
          title: 'Repeated word',
          message: `Remove the duplicated word "${m[1]}".`,
          ruleId: 'WR_REPEATED_WORD',
          scope: 'phrase',
          issueType: 'duplication',
        });
        if (item) results.push(item);
      }

      // Rule 18: 3rd-person singular subject + base verb (e.g. "He go to school" -> "He goes to school")
      const thirdPersonRe = /\b(he|she|it)\s+([a-z]+)\b/gi;
      while ((m = thirdPersonRe.exec(sText)) !== null) {
        const verbLower = m[2].toLowerCase();
        const fixedVerb = THIRD_PERSON_VERBS[verbLower];
        if (!fixedVerb) continue;
        // Skip questions or auxiliary/causative clauses like "Does he go", "Will she come", "Let it go"
        const beforeClause = sText.slice(Math.max(0, m.index - 16), m.index);
        if (AUX_BEFORE_SUBJECT_RE.test(beforeClause)) continue;
        // Skip "it work" when part of "make it work" handled above; avoid "it run" after "let"
        const replacement = `${m[1]} ${preserveCase(m[2], fixedVerb)}`;
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement,
          title: 'Subject-verb agreement',
          message: `With "${m[1]}", use "${fixedVerb}" instead of "${m[2]}".`,
          ruleId: 'WR_SVA_THIRD_PERSON',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 19: Indefinite article agreement ("a orange" -> "an orange", "an book" -> "a book")
      const articleRe = /\b(a|an)\s+([A-Za-z]+)\b/gi;
      while ((m = articleRe.exec(sText)) !== null) {
        const artLower = m[1].toLowerCase();
        const nextWord = m[2];
        const nextLower = nextWord.toLowerCase();
        if (nextWord.length < 2) continue;
        // Skip ALL-CAPS acronyms where pronunciation depends on letter names (e.g. "an HTML", "a URL")
        if (nextWord === nextWord.toUpperCase() && /^[A-Z]+$/.test(nextWord)) continue;
        const startsVowelSound =
          (/^[aeiou]/i.test(nextLower) && !CONSONANT_SOUND_VOWELS_RE.test(nextLower)) ||
          SILENT_H_WORDS.has(nextLower);
        if (artLower === 'a' && startsVowelSound) {
          const fixedArt = preserveCase(m[1], 'an');
          const item = makeLocalMatch({
            offset: base + m.index,
            length: m[0].length,
            text,
            replacement: `${fixedArt} ${nextWord}`,
            title: 'Article agreement',
            message: `Use "${fixedArt}" before "${nextWord}" because it begins with a vowel sound.`,
            ruleId: 'WR_ARTICLE_AN',
            scope: 'phrase',
          });
          if (item) results.push(item);
        } else if (artLower === 'an' && !startsVowelSound && !nextLower.startsWith('h')) {
          const fixedArt = preserveCase(m[1], 'a');
          const item = makeLocalMatch({
            offset: base + m.index,
            length: m[0].length,
            text,
            replacement: `${fixedArt} ${nextWord}`,
            title: 'Article agreement',
            message: `Use "${fixedArt}" before "${nextWord}" because it begins with a consonant sound.`,
            ruleId: 'WR_ARTICLE_A',
            scope: 'phrase',
          });
          if (item) results.push(item);
        }
      }

      // Rule 20: Demonstrative pronoun + verb agreement ("This are" -> "These are", "These is" -> "This is")
      const demPluralRe = /\b(this|that)\s+(are|were)\b/gi;
      while ((m = demPluralRe.exec(sText)) !== null) {
        const fixedDem = preserveCase(m[1], m[1].toLowerCase() === 'this' ? 'these' : 'those');
        const replacement = `${fixedDem} ${m[2]}`;
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement,
          title: 'Demonstrative agreement',
          message: `Use "${fixedDem}" with the plural verb "${m[2]}".`,
          ruleId: 'WR_DEMONSTRATIVE_PLURAL',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      const demSingRe = /\b(these|those)\s+(is|was)\b/gi;
      while ((m = demSingRe.exec(sText)) !== null) {
        const fixedDem = preserveCase(m[1], m[1].toLowerCase() === 'these' ? 'this' : 'that');
        const replacement = `${fixedDem} ${m[2]}`;
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement,
          title: 'Demonstrative agreement',
          message: `Use "${fixedDem}" with the singular verb "${m[2]}".`,
          ruleId: 'WR_DEMONSTRATIVE_SINGULAR',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 21: Modal + "of" confusion ("could of" / "would of" / "should of" / "must of")
      const modalOfRe = /\b(could|would|should|must)\s+of\b/gi;
      while ((m = modalOfRe.exec(sText)) !== null) {
        const replacement = `${m[1]} have`;
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement,
          title: 'Confused word',
          message: `Use "${replacement}" instead of "${m[0]}".`,
          ruleId: 'WR_MODAL_OF',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 22: Comparative + "then" instead of "than" (e.g. "better then" -> "better than")
      const compThenRe = /\b(more|less|better|worse|bigger|smaller|faster|slower|higher|lower|older|younger|greater|rather)\s+then\b/gi;
      while ((m = compThenRe.exec(sText)) !== null) {
        const replacement = `${m[1]} than`;
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement,
          title: 'Confused word',
          message: `Use "than" for comparisons: "${replacement}".`,
          ruleId: 'WR_COMPARATIVE_THAN',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 23: "your welcome" -> "you're welcome"
      const yourWelcomeRe = /\byour\s+welcome\b/gi;
      while ((m = yourWelcomeRe.exec(sText)) !== null) {
        const replacement = `${preserveCase(m[0].slice(0, 4), "you're")} welcome`;
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacement,
          title: 'Confused word',
          message: `Use "${replacement}" (contraction of "you are").`,
          ruleId: 'WR_YOUR_WELCOME',
          scope: 'phrase',
        });
        if (item) results.push(item);
      }

      // Rule 24: Singular countable noun missing article or plural after "to read/write/buy" at clause end
      const bareNounRe = /\bto\s+(read|write)\s+(book|story|letter|article|email)(?=[.!?,;:\s]*$)/gi;
      while ((m = bareNounRe.exec(sText)) !== null) {
        const verb = m[1];
        const noun = m[2];
        const plural = noun.toLowerCase() === 'story' ? 'stories' : noun + 's';
        const article = /^[aeiou]/i.test(noun) ? 'an' : 'a';
        const item = makeLocalMatch({
          offset: base + m.index,
          length: m[0].length,
          text,
          replacements: [`to ${verb} ${plural}`, `to ${verb} ${article} ${noun}`],
          title: 'Missing article or plural',
          message: `Use plural "${plural}" or add an article ("${article} ${noun}").`,
          ruleId: 'WR_BARE_SINGULAR_NOUN',
          scope: 'phrase',
          confidence: 'medium',
        });
        if (item) results.push(item);
      }
    }

    return results;
  }

  // ----------------------------------------- normalization & validation
  function inferScope(errorText, replacement) {
    const errWords = (errorText.trim().match(/\S+/g) || []).length;
    const repWords = (safeStr(replacement).trim().match(/\S+/g) || []).length;
    if (errWords >= 5 || repWords >= 5) return 'sentence';
    if (errWords >= 2 || repWords >= 2) return 'phrase';
    return 'word';
  }

  function inferConfidence({ isLocal, category, issueType, replacements, scope }) {
    if (!replacements || !replacements.length) return 'low';
    if (isLocal) return 'high';
    if (issueType === 'misspelling' || category === 'correctness') {
      return scope === 'phrase' || scope === 'sentence' ? 'high' : 'high';
    }
    if (category === 'clarity' || category === 'engagement') return 'medium';
    if (category === 'delivery') return 'medium';
    return 'low';
  }

  function normalizeRawMatch(raw, text, idGenerator) {
    if (!raw || typeof raw !== 'object' || typeof text !== 'string') return null;

    const offset = raw.offset;
    const length = raw.length;
    if (
      typeof offset !== 'number' ||
      typeof length !== 'number' ||
      !Number.isInteger(offset) ||
      !Number.isInteger(length) ||
      offset < 0 ||
      length <= 0 ||
      offset + length > text.length
    ) {
      return null;
    }

    const errorText = text.slice(offset, offset + length);
    if (!errorText) return null;

    const isLocal = raw.source === 'local';
    const rule = raw.rule || {};

    let replacements;
    if (isLocal) {
      replacements = (raw.replacements || [])
        .filter((v) => typeof v === 'string' && v !== 'null' && v !== 'undefined' && v !== errorText)
        .slice(0, 5);
    } else {
      replacements = (raw.replacements || [])
        .map((r) => (r && typeof r === 'object' ? r.value : r))
        .filter((v) => typeof v === 'string' && v !== 'null' && v !== 'undefined' && v !== errorText)
        .slice(0, 5);
    }

    // Deduplicate replacements while preserving order
    replacements = [...new Set(replacements)];

    const title = isLocal
      ? safeStr(raw.title, 'Suggestion')
      : safeStr(raw.shortMessage) || safeStr(rule.category && rule.category.name) || 'Suggestion';
    const message = safeStr(raw.message, title);
    const ruleId = isLocal ? safeStr(raw.ruleId) : safeStr(rule.id);
    const issueType = isLocal ? safeStr(raw.issueType, 'grammar') : safeStr(rule.issueType);
    const category = isLocal ? safeStr(raw.category, 'correctness') : categorizeMatch(raw);
    const scope = raw.scope || inferScope(errorText, replacements[0] || '');
    const confidence =
      raw.confidence || inferConfidence({ isLocal, category, issueType, replacements, scope });
    const start = offset;
    const end = offset + length;

    return {
      id: typeof idGenerator === 'function' ? idGenerator() : 0,
      offset,
      length,
      start,
      end,
      errorText,
      originalText: errorText,
      message,
      explanation: message,
      title,
      replacements,
      replacement: replacements.length ? replacements[0] : '',
      category,
      ruleId,
      issueType,
      isSpelling: issueType === 'misspelling' || !!raw.isSpelling,
      scope,
      confidence,
      ambiguous: !!raw.ambiguous,
      contextBefore: text.slice(Math.max(0, start - 12), start),
      contextAfter: text.slice(end, Math.min(text.length, end + 12)),
      source: isLocal ? 'local' : 'languagetool',
    };
  }

  // ----------------------------------- merge, deduplicate & resolve overlaps
  function matchRank(m) {
    const scopeScore = (SCOPE_PRIORITY[m.scope] || 1) * 1000;
    const localPhraseBoost = m.source === 'local' && m.scope !== 'word' ? 500 : 0;
    const catScore = (CAT_PRIORITY[m.category] || 1) * 100;
    const lenScore = Math.min(m.length, 99);
    const hasFixBoost = m.replacements.length > 0 ? 50 : 0;
    // Let explicit grammar/common-spelling rules and LanguageTool matches beat generic offline spelling on identical spans
    const genericSpellPenalty = m.ruleId === 'WR_OFFLINE_SPELLING' ? -30 : 0;
    return scopeScore + localPhraseBoost + catScore + hasFixBoost + lenScore + genericSpellPenalty;
  }

  function rangesOverlap(a, b) {
    return a.offset < b.offset + b.length && b.offset < a.offset + a.length;
  }

  function processMatches(text, rawLtMatches, options = {}) {
    if (typeof text !== 'string' || text.trim().length < 3) return [];
    const {
      idGenerator = (() => { let i = 0; return () => ++i; })(),
      enableLocalRules = true,
      enableOfflineSpelling = true,
      personalDictionary = null,
      dictionaryEntries = null,
      filterWhitespace = true,
    } = options;

    const ltList = Array.isArray(rawLtMatches) ? rawLtMatches : [];
    const localList = enableLocalRules ? detectContextualErrors(text) : [];
    const dictEngine = getDictionaryEngine();
    const combinedDictWords = [
      ...(Array.isArray(personalDictionary) ? personalDictionary : []),
      ...(dictEngine && Array.isArray(dictionaryEntries) ? dictEngine.extractWordList(dictionaryEntries) : []),
    ];
    const spellEngine = enableLocalRules && enableOfflineSpelling ? getSpellEngine() : null;
    const spellList = spellEngine
      ? spellEngine.checkSpelling(text, { personalDictionary: combinedDictWords.length ? combinedDictWords : null })
      : [];
    const dictContextList =
      enableLocalRules && dictEngine && Array.isArray(dictionaryEntries) && dictionaryEntries.length
        ? dictEngine.detectDictionaryContextIssues(text, dictionaryEntries)
        : [];

    // 1. Normalize & validate all candidates against the exact original text
    const candidates = [];
    for (const raw of [...localList, ...ltList, ...spellList, ...dictContextList]) {
      const m = normalizeRawMatch(raw, text, idGenerator);
      if (!m) continue;
      if (filterWhitespace && isFalseWhitespaceMatch(m, text)) continue;
      candidates.push(m);
    }

    // 2. Deduplicate identical spans + replacements
    const seen = new Set();
    const deduped = [];
    for (const m of candidates) {
      const key = `${m.offset}|${m.length}|${(m.replacements[0] || '').toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(m);
    }

    // 3. Resolve overlapping ranges: pick highest-ranked (sentence/phrase > word, longer span, correctness)
    const byPriority = [...deduped].sort((a, b) => matchRank(b) - matchRank(a) || a.offset - b.offset);
    const selected = [];
    for (const cand of byPriority) {
      if (selected.some((kept) => rangesOverlap(kept, cand))) continue;
      selected.push(cand);
    }

    // 4. Return sorted in document order (guaranteed non-overlapping, validated against original text)
    selected.sort((a, b) => a.offset - b.offset);
    return selected;
  }

  // ----------------------------------------- offset shifting & validation
  function validateMatchAgainstText(match, text) {
    if (!match || typeof text !== 'string') return false;
    const { offset, length, errorText } = match;
    if (
      typeof offset !== 'number' ||
      typeof length !== 'number' ||
      offset < 0 ||
      length <= 0 ||
      offset + length > text.length
    ) {
      return false;
    }
    return text.slice(offset, offset + length) === errorText;
  }

  function shiftMatches(matches, oldT, newT) {
    if (!Array.isArray(matches)) return [];
    if (oldT === newT) return matches.filter((m) => validateMatchAgainstText(m, newT));
    const min = Math.min(oldT.length, newT.length);
    let p = 0;
    while (p < min && oldT.charCodeAt(p) === newT.charCodeAt(p)) p++;
    let s = 0;
    while (s < min - p && oldT.charCodeAt(oldT.length - 1 - s) === newT.charCodeAt(newT.length - 1 - s)) s++;
    const oldEnd = oldT.length - s;
    const delta = newT.length - oldT.length;
    return matches
      .filter((m) => m.offset + m.length <= p || m.offset >= oldEnd)
      .map((m) => {
        const nextOffset = m.offset >= oldEnd && delta ? m.offset + delta : m.offset;
        const nextEnd = nextOffset + m.length;
        return {
          ...m,
          offset: nextOffset,
          start: nextOffset,
          end: nextEnd,
        };
      })
      .filter((m) => validateMatchAgainstText(m, newT));
  }

  // ----------------------------------------- correction & undo manager
  const MAX_UNDO_STACK = 30;

  function applyCorrectionToState(state, match, replacement) {
    if (!state || !match || typeof replacement !== 'string') return { ok: false, reason: 'invalid_args' };
    if (replacement === 'null' || replacement === 'undefined') return { ok: false, reason: 'invalid_replacement' };
    if (!validateMatchAgainstText(match, state.text)) return { ok: false, reason: 'stale_match' };

    const beforeText = state.text;
    const afterText = beforeText.slice(0, match.offset) + replacement + beforeText.slice(match.offset + match.length);
    if (afterText === beforeText) return { ok: false, reason: 'noop' };

    const edit = {
      offset: match.offset,
      length: match.length,
      errorText: match.errorText,
      replacement,
      match: { ...match },
    };

    const remaining = state.matches.filter((x) => x.id !== match.id);
    const shifted = shiftMatches(remaining, beforeText, afterText);

    const undoEntry = {
      type: 'single',
      beforeText,
      afterText,
      edits: [edit],
    };

    const nextUndo = [...(state.undoStack || []), undoEntry].slice(-MAX_UNDO_STACK);

    state.text = afterText;
    state.matches = shifted;
    state.undoStack = nextUndo;

    return { ok: true, beforeText, afterText, edit, undoEntry };
  }

  function planBatchReplacement(originalText, matches, options = {}) {
    if (typeof originalText !== 'string' || !Array.isArray(matches) || !matches.length) {
      return { ok: false, count: 0, originalText: originalText || '', expectedText: originalText || '', edits: [] };
    }
    const { skipAmbiguous = true } = options;
    const candidates = matches
      .filter(
        (m) =>
          m &&
          Array.isArray(m.replacements) &&
          m.replacements.length > 0 &&
          (!skipAmbiguous || (!m.ambiguous && m.confidence !== 'low')) &&
          validateMatchAgainstText(m, originalText)
      )
      .sort((a, b) => a.offset - b.offset || b.length - a.length);

    // Single forward pass: select non-overlapping edits and construct exact expectedText
    const forwardEdits = [];
    let cursor = 0;
    let out = '';
    for (const m of candidates) {
      if (m.offset < cursor) continue;
      const rep = m.replacements[0];
      if (typeof rep !== 'string' || rep === 'null' || rep === 'undefined' || rep === m.errorText) continue;
      out += originalText.slice(cursor, m.offset) + rep;
      cursor = m.offset + m.length;
      forwardEdits.push({
        offset: m.offset,
        length: m.length,
        start: m.offset,
        end: m.offset + m.length,
        errorText: m.errorText,
        replacement: rep,
        match: { ...m },
      });
    }
    out += originalText.slice(cursor);

    if (!forwardEdits.length || out === originalText) {
      return { ok: false, count: 0, originalText, expectedText: originalText, edits: [] };
    }

    const descendingEdits = [...forwardEdits].reverse();
    return {
      ok: true,
      count: descendingEdits.length,
      originalText,
      expectedText: out,
      edits: descendingEdits,
    };
  }

  function verifyReplacementResult(actualText, expectedText) {
    return {
      ok: typeof actualText === 'string' && actualText === expectedText,
      actualText: typeof actualText === 'string' ? actualText : '',
      expectedText: typeof expectedText === 'string' ? expectedText : '',
    };
  }

  function applyAllCorrectionsToState(state) {
    if (!state || !Array.isArray(state.matches)) return { ok: false, count: 0 };
    const beforeText = state.text;
    const plan = planBatchReplacement(beforeText, state.matches, { skipAmbiguous: true });
    if (!plan.ok) return { ok: false, count: 0 };

    const curText = plan.expectedText;
    const edits = plan.edits;
    const appliedIds = new Set(edits.map((e) => e.match.id));

    const remaining = state.matches.filter((m) => !appliedIds.has(m.id));
    const shifted = shiftMatches(remaining, beforeText, curText);

    const undoEntry = {
      type: 'batch',
      beforeText,
      afterText: curText,
      edits,
    };

    state.text = curText;
    state.matches = shifted;
    state.undoStack = [...(state.undoStack || []), undoEntry].slice(-MAX_UNDO_STACK);

    return { ok: true, count: edits.length, beforeText, afterText: curText, edits, undoEntry };
  }

  function undoLastCorrectionInState(state) {
    if (!state || !Array.isArray(state.undoStack) || !state.undoStack.length) {
      return { ok: false, reason: 'empty_stack' };
    }
    const entry = state.undoStack[state.undoStack.length - 1];
    // Never silently overwrite text if the user modified the text after the correction
    if (state.text !== entry.afterText) {
      return { ok: false, reason: 'text_modified' };
    }

    state.undoStack = state.undoStack.slice(0, -1);
    const restoredMatches = entry.edits.map((e) => ({ ...e.match }));
    const shiftedExisting = shiftMatches(state.matches, entry.afterText, entry.beforeText);

    // Combine restored matches with still-valid existing matches without duplicates
    const seen = new Set(restoredMatches.map((m) => `${m.offset}|${m.length}|${m.ruleId}`));
    const merged = [...restoredMatches];
    for (const m of shiftedExisting) {
      const key = `${m.offset}|${m.length}|${m.ruleId}`;
      if (!seen.has(key)) merged.push(m);
    }
    merged.sort((a, b) => a.offset - b.offset);

    state.text = entry.beforeText;
    state.matches = merged;

    return { ok: true, entry, restoredText: entry.beforeText };
  }

  function dismissMatchInState(state, match, ignoredSet) {
    if (!state || !match) return false;
    const key = `${match.ruleId || ''}|${match.errorText || ''}`;
    if (ignoredSet && typeof ignoredSet.add === 'function') ignoredSet.add(key);
    const beforeLen = state.matches.length;
    state.matches = state.matches.filter((m) => `${m.ruleId || ''}|${m.errorText || ''}` !== key && m.id !== match.id);
    return state.matches.length < beforeLen;
  }

  function handleUserEditInState(state, newText) {
    if (!state || typeof newText !== 'string') return false;
    if (newText === state.text) return false;
    state.matches = shiftMatches(state.matches, state.text, newText);
    state.text = newText;
    // User manually edited or pasted text: invalidate undo entries that no longer match current text
    if (Array.isArray(state.undoStack) && state.undoStack.length) {
      const top = state.undoStack[state.undoStack.length - 1];
      if (top && top.afterText !== newText) state.undoStack = [];
    }
    return true;
  }

  // Pure helper to apply non-overlapping matches to text (for verification & testing)
  function applyMatchesToText(text, matches) {
    if (typeof text !== 'string' || !Array.isArray(matches) || !matches.length) return text;
    const sorted = [...matches]
      .filter((m) => m && Array.isArray(m.replacements) && m.replacements.length > 0)
      .sort((a, b) => b.offset - a.offset);

    let result = text;
    let boundary = Infinity;
    for (const m of sorted) {
      if (m.offset < 0 || m.offset + m.length > boundary || m.offset + m.length > result.length) continue;
      if (result.slice(m.offset, m.offset + m.length) !== m.errorText) continue;
      result = result.slice(0, m.offset) + m.replacements[0] + result.slice(m.offset + m.length);
      boundary = m.offset;
    }
    return result;
  }

  // --------------------------------------------------- writing score engine
  const SCORE_MIN_EFFECTIVE_WORDS = 12;
  const SCORE_DECAY_K = 0.85;

  function classifyIssueKind(m) {
    if (!m || typeof m !== 'object') return 'grammar';
    const cat = safeStr(m.category, 'correctness');
    if (cat === 'clarity') return 'clarity';
    if (cat === 'engagement') return 'engagement';
    if (cat === 'delivery') return 'delivery';

    // Within correctness, distinguish spelling, punctuation, and grammar
    const issueType = safeStr(m.issueType).toLowerCase();
    const ruleId = safeStr(m.ruleId).toUpperCase();
    if (m.isSpelling || issueType === 'misspelling') return 'spelling';
    if (
      issueType === 'typographical' ||
      issueType === 'whitespace' ||
      /PUNCT|WHITESPACE|COMMA|APOSTROPHE|QUOTES|HYPHEN/.test(ruleId)
    ) {
      return 'punctuation';
    }
    return 'grammar';
  }

  function getIssueWeight(m) {
    const kind = classifyIssueKind(m);
    if (kind === 'grammar') {
      return m && (m.scope === 'phrase' || m.scope === 'sentence') ? 3.5 : 3.0;
    }
    if (kind === 'spelling') return 2.5;
    if (kind === 'punctuation') return 1.5;
    if (kind === 'clarity') return 2.0;
    if (kind === 'engagement') return 1.0;
    if (kind === 'delivery') return 1.0;
    return 1.5;
  }

  function deduplicateForScoring(matches) {
    if (!Array.isArray(matches) || !matches.length) return [];
    const active = matches.filter((m) => m && typeof m === 'object' && !m.dismissed);
    const ordered = [...active].sort((a, b) => {
      const aHasOffset = typeof a.offset === 'number' && typeof a.length === 'number';
      const bHasOffset = typeof b.offset === 'number' && typeof b.length === 'number';
      if (aHasOffset && bHasOffset) {
        return getIssueWeight(b) - getIssueWeight(a) || b.length - a.length || a.offset - b.offset;
      }
      return getIssueWeight(b) - getIssueWeight(a);
    });

    const kept = [];
    for (const cand of ordered) {
      const hasRange = typeof cand.offset === 'number' && typeof cand.length === 'number' && cand.length > 0;
      if (hasRange) {
        const overlaps = kept.some(
          (k) =>
            typeof k.offset === 'number' &&
            typeof k.length === 'number' &&
            k.length > 0 &&
            rangesOverlap(k, cand)
        );
        if (overlaps) continue;
      }
      kept.push(cand);
    }
    return kept;
  }

  function computeStructurePenalty(text, words) {
    if (words < 20) return { penalty: 0, sentences: words ? Math.max(1, splitSentences(text).length) : 0 };
    const sents = splitSentences(text).filter((s) => /\S/.test(s.text));
    const count = Math.max(1, sents.length);
    const avgWords = words / count;
    let runOns = 0;
    for (const s of sents) {
      const w = (s.text.match(/\S+/g) || []).length;
      if (w > 45) runOns++;
    }
    const avgPenalty = avgWords > 28 ? Math.min(4, (avgWords - 28) * 0.25) : 0;
    const runOnPenalty = Math.min(4, runOns * 2);
    const penalty = Math.min(8, Math.round((avgPenalty + runOnPenalty) * 100) / 100);
    return { penalty, sentences: count };
  }

  function calculateWritingScore(text, matches = [], options = {}) {
    const safeText = typeof text === 'string' ? text : '';
    const status = options.status || 'done';
    const words = (safeText.match(/\S+/g) || []).length;
    const uniqueMatches = deduplicateForScoring(matches);

    const counts = { correctness: 0, clarity: 0, engagement: 0, delivery: 0 };
    const breakdown = {
      grammar: 0,
      spelling: 0,
      punctuation: 0,
      clarity: 0,
      engagement: 0,
      delivery: 0,
      weightedIssues: 0,
      structurePenalty: 0,
    };

    for (const m of uniqueMatches) {
      const cat = counts[m.category] !== undefined ? m.category : 'correctness';
      counts[cat]++;
      const kind = classifyIssueKind(m);
      breakdown[kind]++;
      breakdown.weightedIssues += getIssueWeight(m);
    }

    const totalSuggestions = uniqueMatches.length;

    if (status === 'error') {
      return {
        score: null,
        state: 'error',
        display: '!',
        label: 'Score unavailable',
        words,
        sentences: 0,
        totalSuggestions: 0,
        counts: { correctness: 0, clarity: 0, engagement: 0, delivery: 0 },
        breakdown: { ...breakdown, weightedIssues: 0 },
      };
    }

    if (words === 0 || safeText.trim().length < 3) {
      return {
        score: null,
        state: 'empty',
        display: '–',
        label: 'No text to score',
        words,
        sentences: 0,
        totalSuggestions: 0,
        counts: { correctness: 0, clarity: 0, engagement: 0, delivery: 0 },
        breakdown: { ...breakdown, weightedIssues: 0 },
      };
    }

    if (status === 'idle' || status === 'checking') {
      return {
        score: null,
        state: 'pending',
        display: '…',
        label: 'Checking…',
        words,
        sentences: Math.max(1, splitSentences(safeText).length),
        totalSuggestions,
        counts,
        breakdown,
      };
    }

    const { penalty: structurePenalty, sentences } = computeStructurePenalty(safeText, words);
    breakdown.structurePenalty = structurePenalty;

    const effectiveWords = Math.max(words, SCORE_MIN_EFFECTIVE_WORDS);
    const density = breakdown.weightedIssues / effectiveWords;
    let rawScore = 100 * Math.exp(-SCORE_DECAY_K * density) - structurePenalty;
    let score = Math.round(rawScore);

    // Never award a perfect 100 when unresolved significant errors exist
    if (counts.correctness > 0 && score >= 99) {
      score = 98;
    } else if (counts.clarity > 0 && score >= 100) {
      score = 99;
    }

    score = Math.max(0, Math.min(100, score));

    return {
      score,
      state: 'scored',
      display: String(score),
      label: 'Overall score',
      words,
      sentences,
      totalSuggestions,
      counts,
      breakdown,
    };
  }

  const api = {
    safeStr,
    categorizeMatch,
    isFalseWhitespaceMatch,
    detectContextualErrors,
    normalizeRawMatch,
    processMatches,
    validateMatchAgainstText,
    shiftMatches,
    applyCorrectionToState,
    planBatchReplacement,
    verifyReplacementResult,
    applyAllCorrectionsToState,
    undoLastCorrectionInState,
    dismissMatchInState,
    handleUserEditInState,
    applyMatchesToText,
    getIssueWeight,
    calculateWritingScore,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
