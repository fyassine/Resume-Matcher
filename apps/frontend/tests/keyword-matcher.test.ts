import { describe, expect, it } from 'vitest';
import {
  calculateMatchStats,
  calculateWeightedMatchStats,
  extractKeywords,
  phraseStems,
  segmentTextByKeywords,
  stemToken,
} from '@/lib/utils/keyword-matcher';

/**
 * Pure JD↔resume keyword logic that drives the match highlighting / stats in
 * the tailor view. Deterministic, no DOM.
 */

describe('extractKeywords', () => {
  it('lowercases and keeps significant words', () => {
    const kw = extractKeywords('Senior Python Engineer with FastAPI');
    expect(kw.has('python')).toBe(true);
    expect(kw.has('fastapi')).toBe(true);
    expect(kw.has('engineer')).toBe(true);
  });

  it('drops stop words (incl. job-posting filler) and short words', () => {
    const kw = extractKeywords('the and with of go ai');
    expect(kw.has('the')).toBe(false);
    expect(kw.has('with')).toBe(false);
    expect(kw.has('go')).toBe(false); // < 3 chars
    expect(kw.has('ai')).toBe(false); // < 3 chars
  });

  it('drops pure numbers but keeps alphanumerics', () => {
    const kw = extractKeywords('5 years 2024 k8s');
    expect(kw.has('5')).toBe(false);
    expect(kw.has('2024')).toBe(false);
    expect(kw.has('years')).toBe(false); // stop word
    expect(kw.has('k8s')).toBe(true); // alphanumeric kept
  });

  it('deduplicates via a Set', () => {
    const kw = extractKeywords('Docker docker DOCKER');
    expect([...kw]).toEqual(['docker']);
  });

  it('returns an empty set when everything is filtered', () => {
    expect(extractKeywords('5 years of experience').size).toBe(0);
  });
});

describe('stemToken', () => {
  it('collapses plurals to a shared stem', () => {
    expect(stemToken('algorithms')).toBe(stemToken('algorithm'));
    expect(stemToken('frameworks')).toBe(stemToken('framework'));
    expect(stemToken('methods')).toBe(stemToken('method'));
  });

  it('collapses -ing / -ed / base forms', () => {
    // 'imaging' and 'image' both reduce to a common stem.
    expect(stemToken('imaging')).toBe(stemToken('image'));
    expect(stemToken('imaged')).toBe(stemToken('image'));
    expect(stemToken('images')).toBe(stemToken('image'));
  });

  it('leaves words shorter than 3 chars untouched', () => {
    expect(stemToken('go')).toBe('go');
    expect(stemToken('ai')).toBe('ai');
  });
});

describe('extractKeywords (fallback path)', () => {
  it('drops curated noise terms from JD-style text', () => {
    const text = 'Virdx in Berlin and Karlsruhe — paradigm shifts at QuantCo';
    const keywords = extractKeywords(text);
    for (const noise of ['virdx', 'berlin', 'karlsruhe', 'quantco', 'paradigm']) {
      expect(keywords.has(noise)).toBe(false);
    }
  });

  it('keeps acronyms even though they are shorter than the min length', () => {
    const text = 'CT and MRI imaging with GPU';
    const keywords = extractKeywords(text);
    expect(keywords.has('ct')).toBe(true);
    expect(keywords.has('mri')).toBe(true);
    expect(keywords.has('gpu')).toBe(true);
  });
});

describe('calculateMatchStats (fallback path)', () => {
  it('matches plural/singular pairs via stemming', () => {
    const resume = 'Trained an algorithm using PyTorch frameworks.';
    const jdStems = extractKeywords('algorithms and framework');
    const stats = calculateMatchStats(resume, jdStems);
    expect(stats.matchCount).toBe(jdStems.size);
    expect(stats.matchPercentage).toBe(100);
  });
});

describe('segmentTextByKeywords', () => {
  it('marks only the matching words, preserving original text + spacing', () => {
    const segments = segmentTextByKeywords('Python and Go', new Set(['python']));
    expect(segments.map((s) => s.text).join('')).toBe('Python and Go'); // lossless
    const matched = segments.filter((s) => s.isMatch).map((s) => s.text);
    expect(matched).toEqual(['Python']); // case-insensitive match, original casing kept
  });

  it('matches nothing when there are no keywords', () => {
    const segments = segmentTextByKeywords('Python FastAPI', new Set());
    expect(segments.some((s) => s.isMatch)).toBe(false);
  });
});

describe('calculateMatchStats', () => {
  it('counts matched JD keywords against the resume and rounds the percentage', () => {
    const stats = calculateMatchStats('Python FastAPI Docker', new Set(['python', 'kubernetes']));
    expect(stats.matchCount).toBe(1);
    expect(stats.totalKeywords).toBe(2);
    expect(stats.matchPercentage).toBe(50);
    expect([...stats.matchedKeywords]).toEqual(['python']);
  });

  it('reports 0% (no divide-by-zero) when the JD has no keywords', () => {
    const stats = calculateMatchStats('Python', new Set());
    expect(stats.matchPercentage).toBe(0);
    expect(stats.matchCount).toBe(0);
  });
});

describe('segmentTextByKeywords (stemmed)', () => {
  it('marks the stemmed form of a JD keyword as matched in raw resume text', () => {
    const stemKeywords = new Set(['imag']); // stem of "imaging"/"image"/"images"
    const segments = segmentTextByKeywords('Working on imaging and 3D images', stemKeywords);
    const matched = segments.filter((s) => s.isMatch).map((s) => s.text);
    expect(matched).toContain('imaging');
    expect(matched).toContain('images');
  });

  it('matches acronyms verbatim, not as substrings', () => {
    // 'ct' must match 'CT' but not appear inside 'connect'.
    const stemKeywords = new Set(['ct']);
    const segments = segmentTextByKeywords('CT scans and connect cables', stemKeywords);
    const matched = segments.filter((s) => s.isMatch).map((s) => s.text);
    expect(matched).toContain('CT');
    expect(matched).not.toContain('connect');
  });
});

describe('calculateWeightedMatchStats', () => {
  it('weights required > preferred > keywords', () => {
    // 1 required matched + 1 preferred matched + 0 others matched out of
    // (1 required) + (2 preferred) + (2 keywords)
    // = (2.0 + 1.5) / (2.0 + 3.0 + 2.0)
    // = 3.5 / 7.0 = 50%
    const stats = calculateWeightedMatchStats('alpha bravo', {
      required_skills: ['alpha'],
      preferred_skills: ['bravo', 'charlie'],
      keywords: ['delta', 'echo'],
    });
    expect(stats.matchPercentage).toBe(50);
    expect(stats.matchCount).toBe(2);
    expect(stats.totalKeywords).toBe(5);
  });

  it('matches multi-word phrases as contiguous stemmed token sequences', () => {
    const stats = calculateWeightedMatchStats(
      'Experienced with medical imaging analysis and 3D reconstruction',
      {
        required_skills: ['medical imaging'], // contiguous → match
        preferred_skills: ['3D scene reconstruction'], // not contiguous → no match
        keywords: [],
      }
    );
    const matched = stats.matched.map((m) => m.keyword);
    const missing = stats.missing.map((m) => m.keyword);
    expect(matched).toContain('medical imaging');
    expect(missing).toContain('3D scene reconstruction');
  });

  it('treats plural and singular JD keywords as matched against either form', () => {
    const stats = calculateWeightedMatchStats('Trained an algorithm', {
      required_skills: ['algorithms'],
      preferred_skills: [],
      keywords: [],
    });
    expect(stats.matchPercentage).toBe(100);
  });

  it('reports zero when no keywords are provided', () => {
    const stats = calculateWeightedMatchStats('anything', {
      required_skills: [],
      preferred_skills: [],
      keywords: [],
    });
    expect(stats.matchPercentage).toBe(0);
    expect(stats.matched).toEqual([]);
    expect(stats.missing).toEqual([]);
  });

  it('exposes a phrase set that lets SkillTag do whole-phrase matching', () => {
    const stats = calculateWeightedMatchStats('graph neural networks', {
      required_skills: ['Graph Neural Networks'],
      preferred_skills: [],
      keywords: [],
    });
    // Skill tag highlights iff `phraseStems(label).join(' ')` is in phraseSet.
    expect(stats.phraseSet.has(phraseStems('Graph Neural Networks').join(' '))).toBe(true);
    // Partial overlap on one token must NOT highlight.
    expect(stats.phraseSet.has(phraseStems('Neural').join(' '))).toBe(false);
  });
});
