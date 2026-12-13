import type { CreatorNoteSample, OriginalityMatch, OriginalityReport } from '../shared/types.js';

function normalizeChineseText(input: string): string {
  return input
    .toLowerCase()
    .replace(/#[^\s#]+/g, '')
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function buildNgrams(text: string, n: number): Set<string> {
  const grams = new Set<string>();
  if (text.length < n) {
    if (text.length > 0) grams.add(text);
    return grams;
  }
  for (let i = 0; i <= text.length - n; i += 1) {
    grams.add(text.slice(i, i + n));
  }
  return grams;
}

function findLongestCommonSubstring(a: string, b: string): string {
  if (!a || !b) return '';
  const maxLenA = Math.min(a.length, 1200);
  const maxLenB = Math.min(b.length, 1200);
  const s1 = a.slice(0, maxLenA);
  const s2 = b.slice(0, maxLenB);

  let longest = 0;
  let endIndex = 0;
  const prev = new Int32Array(s2.length + 1);
  const curr = new Int32Array(s2.length + 1);

  for (let i = 1; i <= s1.length; i += 1) {
    for (let j = 1; j <= s2.length; j += 1) {
      if (s1[i - 1] === s2[j - 1]) {
        curr[j] = prev[j - 1] + 1;
        if (curr[j] > longest) {
          longest = curr[j];
          endIndex = i;
        }
      } else {
        curr[j] = 0;
      }
    }
    prev.set(curr);
    curr.fill(0);
  }

  return longest >= 6 ? s1.slice(endIndex - longest, endIndex) : '';
}

export function checkOriginality(
  draftTitle: string,
  draftBody: string,
  sampleNotes: CreatorNoteSample[]
): OriginalityReport {
  const normalizedDraft = normalizeChineseText(`${draftTitle}${draftBody}`);
  const draft4Grams = buildNgrams(normalizedDraft, 4);
  const flaggedSet = new Set<string>();
  const matches: OriginalityMatch[] = [];

  for (const note of sampleNotes) {
    const normalizedSample = normalizeChineseText(`${note.title}${note.content}`);
    const sample4Grams = buildNgrams(normalizedSample, 4);

    let overlapCount = 0;
    for (const gram of draft4Grams) {
      if (sample4Grams.has(gram)) {
        overlapCount += 1;
      }
    }

    const denom = Math.max(1, Math.min(draft4Grams.size, sample4Grams.size));
    const similarity = Math.round((overlapCount / denom) * 1000) / 10;
    const longestCommonPhrase = findLongestCommonSubstring(normalizedDraft, normalizedSample);

    if (longestCommonPhrase.length >= 8) {
      flaggedSet.add(longestCommonPhrase);
    }

    matches.push({
      sampleNoteId: note.id,
      sampleTitle: note.title,
      ngramSimilarity: similarity,
      longestCommonPhrase,
    });
  }

  matches.sort((a, b) => b.ngramSimilarity - a.ngramSimilarity);
  const maxSimilarity = matches.length > 0 ? matches[0].ngramSimilarity : 0;
  const longestLen = matches.reduce(
    (max, item) => Math.max(max, item.longestCommonPhrase.length),
    0
  );

  // Penalize slightly if there is a verbatim phrase longer than 12 characters
  const phrasePenalty = longestLen >= 12 ? Math.min(20, (longestLen - 10) * 1.5) : 0;
  const originalityScore = Math.max(
    0,
    Math.min(100, Math.round((100 - maxSimilarity - phrasePenalty) * 10) / 10)
  );

  let verdict: 'safe' | 'review' | 'risk' = 'safe';
  if (originalityScore < 75 || maxSimilarity >= 25 || longestLen >= 18) {
    verdict = 'risk';
  } else if (originalityScore < 88 || maxSimilarity >= 12 || longestLen >= 12) {
    verdict = 'review';
  }

  return {
    originalityScore,
    maxSimilarity,
    verdict,
    flaggedPhrases: Array.from(flaggedSet).slice(0, 6),
    matches: matches.slice(0, 5),
    checkedAt: new Date().toISOString(),
  };
}
