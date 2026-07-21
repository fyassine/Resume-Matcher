/**
 * Keyword extraction and matching utilities for JD-Resume comparison.
 *
 * Two scoring paths:
 *
 * 1. **Weighted scoring (preferred)** — uses LLM-extracted JD keywords from
 *    the backend (`JobKeywords`). `required_skills` count 2×, `preferred_skills`
 *    1.5×, `keywords` 1×. Phrases match as contiguous stemmed token sequences.
 *
 * 2. **Local fallback** — when the backend has no cached keywords, we tokenize
 *    the raw JD and score unigram overlap minus a curated stoplist.
 *
 * Both paths use the same Porter stemmer so plurals/-ing/-ed forms align,
 * and the same acronym whitelist so MRI/CT/MSc/PhD are matched verbatim.
 *
 * Kept in lockstep with `apps/backend/app/services/refiner.py`.
 */

export interface JobKeywords {
  required_skills: string[];
  preferred_skills: string[];
  keywords: string[];
}

const STOP_WORDS = new Set([
  // Articles & pronouns
  'a',
  'an',
  'the',
  'i',
  'me',
  'my',
  'myself',
  'we',
  'our',
  'ours',
  'ourselves',
  'you',
  'your',
  'yours',
  'yourself',
  'yourselves',
  'he',
  'him',
  'his',
  'himself',
  'she',
  'her',
  'hers',
  'herself',
  'it',
  'its',
  'itself',
  'they',
  'them',
  'their',
  'theirs',
  'themselves',
  'what',
  'which',
  'who',
  'whom',
  'this',
  'that',
  'these',
  'those',
  // Verbs (common)
  'am',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'have',
  'has',
  'had',
  'having',
  'do',
  'does',
  'did',
  'doing',
  'will',
  'would',
  'could',
  'should',
  'might',
  'must',
  'shall',
  'can',
  'need',
  'dare',
  'ought',
  'used',
  // Prepositions & conjunctions
  'and',
  'but',
  'if',
  'or',
  'because',
  'as',
  'until',
  'while',
  'of',
  'at',
  'by',
  'for',
  'with',
  'about',
  'against',
  'between',
  'into',
  'through',
  'during',
  'before',
  'after',
  'above',
  'below',
  'to',
  'from',
  'up',
  'down',
  'in',
  'out',
  'on',
  'off',
  'over',
  'under',
  'again',
  'further',
  'then',
  'once',
  'nor',
  'so',
  'yet',
  'both',
  'either',
  'neither',
  'not',
  'only',
  // Generic
  'here',
  'there',
  'when',
  'where',
  'why',
  'how',
  'all',
  'each',
  'every',
  'few',
  'more',
  'most',
  'other',
  'some',
  'such',
  'no',
  'own',
  'same',
  'than',
  'too',
  'very',
  'just',
  'also',
  'now',
  'etc',
  'within',
  // JD boilerplate (low signal)
  'role',
  'position',
  'job',
  'work',
  'working',
  'team',
  'company',
  'looking',
  'seeking',
  'required',
  'requirements',
  'responsibilities',
  'qualifications',
  'preferred',
  'experience',
  'years',
  'year',
  'ability',
  'skills',
  'knowledge',
  'strong',
  'excellent',
  'good',
  'great',
  'well',
  'include',
  'including',
  'includes',
  'like',
  'via',
  'help',
  'helps',
  'helping',
  'deliver',
  'delivers',
  'across',
  'using',
  'use',
  'uses',
  'new',
  'high',
  'low',
  'large',
  'small',
  'broad',
  'range',
  'fundamental',
  'particular',
  'emphasis',
  'effort',
  'efforts',
  'principle',
  'principles',
  'task',
  'tasks',
  'field',
  'fields',
  'related',
  'relevant',
  'similar',
  'various',
  'varied',
  'ongoing',
  'apply',
  'applying',
  'push',
  'boundaries',
  'performance',
  'starting',
  'started',
  'free',
  'side',
  'effects',
  'fully',
  'replace',
  'replaces',
  'replacing',
  'optimizing',
  'optimized',
  'pioneer',
  'pioneers',
  'pioneering',
  'former',
  'highly',
  'skilled',
  'colleagues',
  'embraces',
  'embrace',
  'different',
  'viewpoints',
  'ideas',
  'revels',
  'finding',
  'solutions',
  'challenging',
  'problems',
  'values',
  'clients',
  'user',
  'base',
  'strives',
  'impactful',
  'cutting',
  'edge',
  'collaborate',
  'collaboration',
  'mission',
  'critical',
  'code',
  'affects',
  'affect',
  'millions',
  'people',
  'impacts',
  'billions',
  'dollars',
  'excited',
  'writing',
  'feel',
  'way',
  'forward',
  'hearing',
  'background',
  'unit',
  'making',
  'reality',
  'detection',
  'treatment',
  'changing',
  'paradigm',
  'intends',
  'alternative',
  'solving',
  'challenges',
  'change',
  'medicine',
  'aims',
  'aim',
  'changes',
  'assessed',
  'builds',
  'build',
  'building',
  'support',
  'driven',
  'global',
  'globally',
  'distributed',
  'offices',
  'industries',
  'industry',
  'process',
  'processes',
  'business',
  'customers',
  'customer',
  'organizations',
  'world',
  'office',
  // Locations / company-history filler
  'virdx',
  'quantco',
  'harvard',
  'stanford',
  'google',
  'meta',
  'tesla',
  'amazon',
  'berlin',
  'boston',
  'cologne',
  'karlsruhe',
  'london',
  'munich',
  'san',
  'francisco',
  'zurich',
  'usa',
  'europe',
  'european',
  'american',
  'asia',
  'remote',
  'hybrid',
  'onsite',
  'fulltime',
  'parttime',
  'time',
]);

// Acronyms that bypass the length and stopword filters. Matched
// case-insensitively but **exact** (no stemming): 'CT' never collapses into
// 'connect'.
const ACRONYM_WHITELIST = new Set([
  'mri',
  'ct',
  'phd',
  'msc',
  'bsc',
  'ros',
  'rag',
  'nlp',
  'gnn',
  'gpu',
  'cnn',
  'lstm',
  'k8s',
]);

const MIN_WORD_LENGTH = 3;

/**
 * Minimal Porter stemmer. Covers the plural/singular and -ing/-ed forms that
 * dominate JD/resume mismatches ("imaging" ↔ "image", "algorithms" ↔
 * "algorithm"). Words shorter than 3 chars are returned unchanged.
 */
export function stemToken(word: string): string {
  let w = word.toLowerCase();
  if (w.length < 3) return w;

  // Step 1a: plurals
  if (w.endsWith('sses')) {
    w = w.slice(0, -2);
  } else if (w.endsWith('ies')) {
    w = w.slice(0, -2);
  } else if (w.endsWith('ss')) {
    // keep
  } else if (w.endsWith('s')) {
    w = w.slice(0, -1);
  }

  // Step 1b: -ed / -ing (only if the stem contains a vowel)
  const hasVowel = (s: string): boolean => /[aeiou]/.test(s);
  let changed = false;
  if (w.endsWith('eed')) {
    if (hasVowel(w.slice(0, -3))) w = w.slice(0, -1);
  } else if (w.endsWith('ed') && hasVowel(w.slice(0, -2))) {
    w = w.slice(0, -2);
    changed = true;
  } else if (w.endsWith('ing') && hasVowel(w.slice(0, -3))) {
    w = w.slice(0, -3);
    changed = true;
  }

  if (changed) {
    if (w.endsWith('at') || w.endsWith('bl') || w.endsWith('iz')) {
      w = w + 'e';
    } else if (
      w.length >= 2 &&
      w[w.length - 1] === w[w.length - 2] &&
      !'lsz'.includes(w[w.length - 1])
    ) {
      w = w.slice(0, -1);
    } else if (
      w.length === 3 &&
      !'aeiou'.includes(w[2]) &&
      'aeiou'.includes(w[1]) &&
      !'aeiou'.includes(w[0])
    ) {
      w = w + 'e';
    }
  }

  // Step 2-ish: drop common derivational suffixes
  const suffixes = ['ization', 'ational', 'tional', 'ation', 'ment', 'ness', 'ity', 'ly'];
  for (const s of suffixes) {
    if (w.endsWith(s) && w.length - s.length >= 3) {
      w = w.slice(0, -s.length);
      break;
    }
  }

  // Drop a trailing silent "e" so "image"/"imaging"/"imaged" collapse to the
  // same stem ("imag"). Only kicks in for ≥4-char words where the char before
  // the 'e' is a consonant — leaves "the"/"see"/"be" alone.
  if (w.length >= 4 && w.endsWith('e') && !'aeiou'.includes(w[w.length - 2])) {
    w = w.slice(0, -1);
  }

  // Final: "y" → "i" so "frequency"/"frequencies" align
  if (w.length >= 3 && w.endsWith('y') && !'aeiou'.includes(w[w.length - 2])) {
    w = w.slice(0, -1) + 'i';
  }

  return w;
}

const TOKEN_RE = /[a-z0-9]+(?:-[a-z0-9]+)*/g;

/** Lowercase tokenizer: alphanumeric runs and hyphenated compounds. */
export function tokenizeRaw(text: string): string[] {
  return text.toLowerCase().match(TOKEN_RE) ?? [];
}

/** Tokenize + stem; acronyms keep their literal form. */
export function stemTokens(text: string): string[] {
  return tokenizeRaw(text).map((tok) => (ACRONYM_WHITELIST.has(tok) ? tok : stemToken(tok)));
}

/** Stemmed tokens of a single JD keyword (may be multi-word). */
export function phraseStems(phrase: string): string[] {
  return stemTokens(phrase);
}

/** Sliding-window contiguous match of `needle` in `haystack`. */
function containsPhrase(needle: string[], haystack: string[]): boolean {
  if (needle.length === 0) return false;
  if (needle.length > haystack.length) return false;
  if (needle.length === 1) return haystack.includes(needle[0]);
  outer: for (let i = 0; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return true;
  }
  return false;
}

/**
 * Extract significant keywords (fallback path).
 * Filters stop words, short words, and pure numbers; stems the rest.
 */
export function extractKeywords(text: string): Set<string> {
  const keywords = new Set<string>();
  for (const word of tokenizeRaw(text)) {
    if (ACRONYM_WHITELIST.has(word)) {
      keywords.add(word);
      continue;
    }
    if (word.length < MIN_WORD_LENGTH) continue;
    if (STOP_WORDS.has(word)) continue;
    if (/^\d+$/.test(word)) continue;
    keywords.add(stemToken(word));
  }
  return keywords;
}

/**
 * Split text into segments, marking which segments match a JD keyword.
 * A segment matches if its stem is in `stemKeywords` OR the literal lowercase
 * acronym is in the keyword set.
 */
export function segmentTextByKeywords(
  text: string,
  stemKeywords: Set<string>
): Array<{ text: string; isMatch: boolean }> {
  const segments: Array<{ text: string; isMatch: boolean }> = [];
  const parts = text.split(/([^a-zA-Z0-9-]+)/);

  for (const part of parts) {
    if (!part) continue;
    const isWord = /^[a-zA-Z0-9-]+$/.test(part);
    if (!isWord) {
      segments.push({ text: part, isMatch: false });
      continue;
    }
    const lower = part.toLowerCase().replace(/^-+|-+$/g, '');
    const isMatch = ACRONYM_WHITELIST.has(lower)
      ? stemKeywords.has(lower)
      : stemKeywords.has(stemToken(lower));
    segments.push({ text: part, isMatch });
  }
  return segments;
}

/**
 * Fallback match stats: unigram overlap between resume text and a Set of
 * stemmed JD keywords. Used when the backend hasn't cached LLM keywords yet.
 */
export function calculateMatchStats(
  resumeText: string,
  jdKeywordStems: Set<string>
): {
  matchedKeywords: Set<string>;
  matchCount: number;
  totalKeywords: number;
  matchPercentage: number;
} {
  const resumeKeywords = extractKeywords(resumeText);
  const matchedKeywords = new Set<string>();
  for (const kw of jdKeywordStems) {
    if (resumeKeywords.has(kw)) matchedKeywords.add(kw);
  }
  const matchCount = matchedKeywords.size;
  const totalKeywords = jdKeywordStems.size;
  const matchPercentage = totalKeywords > 0 ? Math.round((matchCount / totalKeywords) * 100) : 0;
  return { matchedKeywords, matchCount, totalKeywords, matchPercentage };
}

// Weights mirror `_KEYWORD_WEIGHTS` in apps/backend/app/services/refiner.py.
const KEYWORD_WEIGHTS = {
  required_skills: 2.0,
  preferred_skills: 1.5,
  keywords: 1.0,
} as const;

export interface MatchedKeyword {
  keyword: string;
  bucket: keyof typeof KEYWORD_WEIGHTS;
  weight: number;
}

export interface WeightedMatchStats {
  matchPercentage: number;
  matched: MatchedKeyword[];
  missing: MatchedKeyword[];
  totalKeywords: number;
  matchCount: number;
  /** Set of stemmed tokens of every matched JD keyword — drives bullet
   *  highlighting in the resume column. */
  stemKeywords: Set<string>;
  /** Set of stemmed phrases (joined by space) for every JD keyword — drives
   *  whole-phrase matching on SkillTag chips. */
  phraseSet: Set<string>;
}

/**
 * Weighted JD-vs-resume score using the LLM-extracted keyword buckets.
 *
 * Score = sum(weights of matched) / sum(weights of all) × 100.
 * Highest-priority bucket wins on duplicates across buckets.
 */
export function calculateWeightedMatchStats(
  resumeText: string,
  jdKeywords: JobKeywords
): WeightedMatchStats {
  const resumeStems = stemTokens(resumeText);

  const matched: MatchedKeyword[] = [];
  const missing: MatchedKeyword[] = [];
  const stemKeywords = new Set<string>();
  const phraseSet = new Set<string>();
  let matchedWeight = 0;
  let totalWeight = 0;
  const seen = new Set<string>();

  const buckets: Array<keyof typeof KEYWORD_WEIGHTS> = [
    'required_skills',
    'preferred_skills',
    'keywords',
  ];

  for (const bucket of buckets) {
    const values = jdKeywords[bucket] ?? [];
    for (const raw of values) {
      if (typeof raw !== 'string') continue;
      const kw = raw.trim();
      if (!kw) continue;
      const key = kw.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const weight = KEYWORD_WEIGHTS[bucket];
      const stems = phraseStems(kw);
      if (stems.length > 0) {
        phraseSet.add(stems.join(' '));
        for (const s of stems) stemKeywords.add(s);
      }

      totalWeight += weight;
      const entry: MatchedKeyword = { keyword: kw, bucket, weight };
      if (containsPhrase(stems, resumeStems)) {
        matched.push(entry);
        matchedWeight += weight;
      } else {
        missing.push(entry);
      }
    }
  }

  const matchPercentage = totalWeight > 0 ? Math.round((matchedWeight / totalWeight) * 100) : 0;

  return {
    matchPercentage,
    matched,
    missing,
    totalKeywords: matched.length + missing.length,
    matchCount: matched.length,
    stemKeywords,
    phraseSet,
  };
}
