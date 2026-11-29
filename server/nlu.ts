import type {
  CrowdLevel,
  LocationRecord,
  VoiceInterpretRequest,
  VoiceInterpretResponse,
  VoicePendingState,
} from '../shared/types.js';
import { addCrowdReport, getAllLocations } from './db.js';
import { interpretWithGroq } from './groq.js';
import { buildLocationSummary } from './intelligence.js';

const WORD_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  twentyfive: 25,
  thirty: 30,
  forty: 40,
  fortyfive: 45,
  fifty: 50,
  sixty: 60,
};

const OTHER_CITIES_OR_UNLISTED =
  /\b(tirupur|tiruppur|erode|salem|chennai|madurai|trichy|tiruchirappalli|pollachi|mettupalayam|ooty|udhagamandalam|karur|namakkal|hosur|vellore|bangalore|bengaluru|kmch|kovai\s+medical|ramakrishna|prozone|brookefields|fun\s+mall|indian\s+bank|sbi|state\s+bank)\b/i;

const UNAVAILABLE_LOCATION_MSG =
  'Sorry, that location is not available in QueueLess. I currently only support the 10 listed locations in Coimbatore.';

function replaceWordNumbers(text: string): string {
  let out = text.toLowerCase();
  for (const [word, num] of Object.entries(WORD_NUMBERS)) {
    out = out.replace(new RegExp(`\\b${word}\\b`, 'gi'), String(num));
  }
  return out;
}

export function extractWaitMinutes(text: string, allowBareNumber = false): number | undefined {
  const norm = replaceWordNumbers(text);

  if (/\b1\s*and\s*(?:a\s*)?half\s*hours?\b/i.test(norm)) return 90;
  if (/\bhalf\s*(?:an\s*)?hour\b/i.test(norm)) return 30;

  const hourMatch = norm.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|hr)\b/i);
  if (hourMatch) {
    return Math.round(parseFloat(hourMatch[1]) * 60);
  }

  const minMatch = norm.match(/(\d+)\s*(?:minutes?|mins?|min)\b/i);
  if (minMatch) {
    return parseInt(minMatch[1], 10);
  }

  if (allowBareNumber) {
    const bareMatch = norm.trim().match(/^(?:around|about|approx(?:imately)?|maybe|nearly)?\s*(\d{1,3})$/i);
    if (bareMatch) {
      return parseInt(bareMatch[1], 10);
    }
  }

  return undefined;
}

export function extractCrowdLevel(text: string): CrowdLevel | undefined {
  const lower = text.toLowerCase();
  if (
    /\b(very\s+crowded|heavily\s+crowded|super\s+crowded|extremely\s+crowded|heavy|severe|packed|jammed|huge\s+crowd|long\s+line|long\s+queue|too\s+crowded)\b/i.test(
      lower
    )
  ) {
    return 'heavy';
  }
  if (/\b(moderate(?:ly)?(?:\s+crowded)?|medium|average|normal|steady|some\s+crowd|okay)\b/i.test(lower)) {
    return 'moderate';
  }
  if (
    /\b(less\s+crowd(?:ed)?|not\s+crowded|no\s+crowd|empty|quiet|free|fast|low\s+crowd|short\s+line|short\s+queue|hardly\s+anyone)\b/i.test(
      lower
    )
  ) {
    return 'less';
  }
  if (/\b(crowded|busy|rush)\b/i.test(lower)) {
    return 'heavy';
  }
  return undefined;
}

export interface LocationMatchResult {
  match: LocationRecord | null;
  ambiguous: LocationRecord[];
  unavailable?: boolean;
}

export function matchLocationWithAmbiguity(
  text: string,
  locations: LocationRecord[]
): LocationMatchResult {
  const lower = text.toLowerCase();

  if (OTHER_CITIES_OR_UNLISTED.test(lower)) {
    return { match: null, ambiguous: [], unavailable: true };
  }

  const exactHits: Array<{ loc: LocationRecord; score: number }> = [];
  const partialHits: Array<{ loc: LocationRecord; score: number }> = [];

  for (const loc of locations) {
    const candidates = [loc.name, ...loc.aliases];
    let bestExact = 0;
    let bestPartial = 0;

    for (const cand of candidates) {
      const cLower = cand.toLowerCase();
      if (lower.includes(cLower)) {
        bestExact = Math.max(bestExact, cLower.length + 20);
      } else {
        const tokens = cLower
          .replace(/[()]/g, '')
          .split(/\s+/)
          .filter(
            (t) =>
              t.length >= 3 &&
              ![
                'coimbatore',
                'hospital',
                'hospitals',
                'office',
                'central',
                'government',
                'govt',
              ].includes(t)
          );
        const hits = tokens.filter((t) => lower.includes(t)).length;
        if (hits > 0 && hits / Math.max(1, tokens.length) >= 0.5) {
          bestPartial = Math.max(bestPartial, hits * 8 + (hits / tokens.length) * 10);
        }
      }
    }

    if (bestExact > 0) {
      exactHits.push({ loc, score: bestExact });
    } else if (bestPartial > 0) {
      partialHits.push({ loc, score: bestPartial });
    }
  }

  if (exactHits.length > 0) {
    exactHits.sort((a, b) => b.score - a.score);
    const top = exactHits[0];
    const tied = exactHits.filter((h) => h.score === top.score);
    if (tied.length > 1) {
      return { match: null, ambiguous: tied.map((t) => t.loc) };
    }
    return { match: top.loc, ambiguous: [] };
  }

  if (partialHits.length === 1) {
    return { match: partialHits[0].loc, ambiguous: [] };
  }

  if (partialHits.length > 1) {
    partialHits.sort((a, b) => b.score - a.score);
    if (partialHits[0].score - partialHits[1].score <= 4) {
      return {
        match: null,
        ambiguous: partialHits.slice(0, 3).map((p) => p.loc),
      };
    }
    return { match: partialHits[0].loc, ambiguous: [] };
  }

  if (
    /\b[a-z]{3,}\s+(?:govt\.?|government)?\s*hospital\b/i.test(lower) &&
    !/\b(?:the|this|a|my|any|nearest|nearby)\s+(?:govt\.?|government)?\s*hospital\b/i.test(lower)
  ) {
    return { match: null, ambiguous: [], unavailable: true };
  }

  if (/\bhospital\b/i.test(lower)) {
    return {
      match: null,
      ambiguous: locations.filter((l) => l.category === 'hospital'),
    };
  }
  if (/\b(office|govt|government|public\s+office)\b/i.test(lower)) {
    return {
      match: null,
      ambiguous: locations.filter((l) => l.category === 'public_office'),
    };
  }
  if (/\b(restaurant|hotel|food|dining)\b/i.test(lower)) {
    return {
      match: null,
      ambiguous: locations.filter((l) => l.category === 'restaurant'),
    };
  }
  if (/\bgandhipuram\b/i.test(lower)) {
    return {
      match: null,
      ambiguous: locations.filter((l) => l.address.toLowerCase().includes('gandhipuram')),
    };
  }
  if (/\bpeelamedu\b/i.test(lower)) {
    return {
      match: null,
      ambiguous: locations.filter((l) => l.address.toLowerCase().includes('peelamedu')),
    };
  }

  return { match: null, ambiguous: [] };
}

export function matchLocation(
  text: string,
  locations: LocationRecord[]
): LocationRecord | null {
  return matchLocationWithAmbiguity(text, locations).match;
}

const OFF_TOPIC_REPLY =
  'I can only share crowd summaries and accept crowd reports for the 10 Coimbatore locations.';

function isOutOfScope(text: string): boolean {
  return /\b(weather|cricket|score|movie|joke|news|recipe|prime\s*minister|stock|calendar|documents?|checklist|fees?|book(?:\s+an?)?|appointment|apply|application|phone\s*number|contact|directions?|route|menu|price|cost|salary|flight|train|bus)\b/i.test(
    text
  );
}

function isQuestionIntent(text: string): boolean {
  const trimmed = text.trim().toLowerCase();
  if (trimmed.endsWith('?')) return true;
  return /^(how|what|is|are|tell\s+me|check|show|give|read|summary|status)\b/i.test(trimmed);
}

function levelLabel(level: CrowdLevel): string {
  switch (level) {
    case 'less':
      return 'less crowded';
    case 'moderate':
      return 'moderately crowded';
    case 'heavy':
      return 'very crowded';
  }
}

export function interpretEnglishVoice(
  req: VoiceInterpretRequest
): VoiceInterpretResponse {
  const text = req.text.trim();
  const prev: VoicePendingState = req.pending ?? {};

  if (text.length < 2 && !(prev.intent === 'report' && /^\d+$/.test(text))) {
    return {
      intent: 'unclear',
      replyText: 'I did not catch that. Please ask for a place summary or report a crowd.',
      speakText: 'I did not catch that. Please try again.',
      pending: prev,
    };
  }

  if (isOutOfScope(text)) {
    const msg =
      'I can share crowd summaries and accept crowd reports for the 10 Coimbatore locations.';
    return {
      intent: 'out_of_scope',
      replyText: msg,
      speakText: msg,
    };
  }

  const locations = getAllLocations();
  const locResult = matchLocationWithAmbiguity(text, locations);

  if (locResult.unavailable) {
    return {
      intent: 'out_of_scope',
      replyText: UNAVAILABLE_LOCATION_MSG,
      speakText: UNAVAILABLE_LOCATION_MSG,
      usedModel: 'rules-fallback',
    };
  }

  const matchedLoc =
    locResult.match ??
    (prev.locationId ? locations.find((l) => l.id === prev.locationId) ?? null : null);

  const allowBare = prev.intent === 'report' && prev.waitMinutes === undefined;
  const waitMinutes = extractWaitMinutes(text, allowBare) ?? prev.waitMinutes;
  const crowdLevel = extractCrowdLevel(text) ?? prev.crowdLevel;
  const explicitReport = /\b(report|submit|log|update|i\s+am\s+at|i'm\s+at|currently\s+at)\b/i.test(
    text
  );
  const looksLikeQuestion =
    prev.intent !== 'report' &&
    isQuestionIntent(text) &&
    extractWaitMinutes(text) === undefined &&
    !explicitReport;

  const mergedPending: VoicePendingState = {
    locationId: matchedLoc?.id,
    intent: looksLikeQuestion
      ? 'ask'
      : explicitReport || waitMinutes !== undefined || crowdLevel !== undefined
        ? 'report'
        : prev.intent,
    crowdLevel,
    waitMinutes,
    note: prev.note ? `${prev.note}; ${text}` : text,
  };

  if (!matchedLoc && locResult.ambiguous.length > 1) {
    const names = locResult.ambiguous.map((l) => l.name).join(', ');
    const msg = `Which location did you mean: ${names}?`;
    return {
      intent: 'clarify',
      replyText: msg,
      speakText: msg,
      candidateLocations: locResult.ambiguous.map((l) => ({ id: l.id, name: l.name })),
      pending: mergedPending,
    };
  }

  if (
    looksLikeQuestion ||
    (matchedLoc &&
      waitMinutes === undefined &&
      crowdLevel === undefined &&
      mergedPending.intent !== 'report')
  ) {
    if (!matchedLoc) {
      const msg =
        'Which of the 10 Coimbatore places would you like the crowd summary for?';
      return {
        intent: 'clarify',
        replyText: msg,
        speakText: msg,
        pending: { ...mergedPending, intent: 'ask' },
      };
    }

    const summary = buildLocationSummary(matchedLoc);
    return {
      intent: 'ask',
      replyText: summary.spokenSummary,
      speakText: summary.spokenSummary,
      matchedLocationId: matchedLoc.id,
      summary,
      usedModel: 'rules-fallback',
    };
  }

  if (
    explicitReport ||
    waitMinutes !== undefined ||
    crowdLevel !== undefined ||
    mergedPending.intent === 'report'
  ) {
    if (!matchedLoc) {
      const msg =
        'Got your crowd details. Which Coimbatore location are you reporting for?';
      return {
        intent: 'clarify',
        replyText: msg,
        speakText: msg,
        pending: { ...mergedPending, intent: 'report' },
      };
    }

    // Never auto-guess waiting time from crowd adjectives; ask the user
    if (waitMinutes === undefined) {
      const msg = crowdLevel
        ? `Got it — ${matchedLoc.name} is ${levelLabel(crowdLevel)}. Approximately how many minutes is the waiting time?`
        : `Got it, ${matchedLoc.name}. Approximately how many minutes is the waiting time right now?`;
      return {
        intent: 'clarify',
        replyText: msg,
        speakText: msg,
        matchedLocationId: matchedLoc.id,
        pending: { ...mergedPending, locationId: matchedLoc.id, intent: 'report' },
      };
    }

    const finalLevel: CrowdLevel =
      crowdLevel ??
      (waitMinutes <= 15 ? 'less' : waitMinutes <= 30 ? 'moderate' : 'heavy');

    const report = addCrowdReport({
      locationId: matchedLoc.id,
      crowdLevel: finalLevel,
      waitMinutes,
      note: mergedPending.note ?? text,
      source: 'voice',
    });

    const summary = buildLocationSummary(matchedLoc);
    const confirmation = `Saved your report for ${matchedLoc.name} (${levelLabel(finalLevel)}, ${waitMinutes} min wait).`;

    return {
      intent: 'report',
      replyText: confirmation,
      speakText: confirmation,
      matchedLocationId: matchedLoc.id,
      summary,
      submittedReport: report,
      usedModel: 'rules-fallback',
    };
  }

  const fallback =
    'Try asking "How is the crowd at Coimbatore RTO?" or reporting "Coimbatore GH is very crowded, 40 minutes wait."';
  return {
    intent: 'unclear',
    replyText: fallback,
    speakText: fallback,
    usedModel: 'rules-fallback',
  };
}

export async function interpretVoiceTurn(
  req: VoiceInterpretRequest
): Promise<VoiceInterpretResponse> {
  const text = req.text.trim();
  if (text.length < 2) {
    return interpretEnglishVoice(req);
  }

  if (isOutOfScope(text)) {
    return {
      intent: 'out_of_scope',
      replyText: OFF_TOPIC_REPLY,
      speakText: OFF_TOPIC_REPLY,
      usedModel: 'scope-guard',
    };
  }

  const locations = getAllLocations();
  const preCheck = matchLocationWithAmbiguity(text, locations);
  if (preCheck.unavailable) {
    return {
      intent: 'out_of_scope',
      replyText: UNAVAILABLE_LOCATION_MSG,
      speakText: UNAVAILABLE_LOCATION_MSG,
      usedModel: 'location-guard',
    };
  }

  const groqRes = await interpretWithGroq({
    text,
    locations,
    pending: req.pending,
    history: req.history,
  });

  if (!groqRes) {
    return interpretEnglishVoice(req);
  }

  if (groqRes.intent === 'out_of_scope') {
    return {
      intent: 'out_of_scope',
      replyText: groqRes.replyText,
      speakText: groqRes.replyText,
      usedModel: groqRes.usedModel,
    };
  }

  const matchedLoc = groqRes.locationId
    ? locations.find((l) => l.id === groqRes.locationId) ?? null
    : req.pending?.locationId
      ? locations.find((l) => l.id === req.pending!.locationId) ?? null
      : null;

  if (groqRes.intent === 'ask' && matchedLoc) {
    const summary = buildLocationSummary(matchedLoc);
    return {
      intent: 'ask',
      replyText: summary.spokenSummary,
      speakText: summary.spokenSummary,
      matchedLocationId: matchedLoc.id,
      summary,
      usedModel: groqRes.usedModel,
    };
  }

  const resolvedCrowdLevel = groqRes.crowdLevel ?? req.pending?.crowdLevel ?? null;
  const resolvedWaitMinutes =
    groqRes.waitMinutes ??
    req.pending?.waitMinutes ??
    extractWaitMinutes(text, req.pending?.intent === 'report') ??
    null;

  // Only save a report if we have BOTH a valid location AND an explicit waiting time
  if (
    (groqRes.intent === 'report' || req.pending?.intent === 'report') &&
    matchedLoc &&
    resolvedWaitMinutes !== null
  ) {
    const finalLevel: CrowdLevel =
      resolvedCrowdLevel ??
      (resolvedWaitMinutes <= 15
        ? 'less'
        : resolvedWaitMinutes <= 30
          ? 'moderate'
          : 'heavy');

    const report = addCrowdReport({
      locationId: matchedLoc.id,
      crowdLevel: finalLevel,
      waitMinutes: resolvedWaitMinutes,
      note: req.pending?.note ? `${req.pending.note}; ${text}` : text,
      source: 'voice',
    });

    const summary = buildLocationSummary(matchedLoc);
    const confirmation = `Saved your report for ${matchedLoc.name} (${levelLabel(finalLevel)}, ${resolvedWaitMinutes} min wait).`;

    return {
      intent: 'report',
      replyText: confirmation,
      speakText: confirmation,
      matchedLocationId: matchedLoc.id,
      summary,
      submittedReport: report,
      usedModel: groqRes.usedModel,
    };
  }

  // If LLM wanted to report without explicit waiting time, ask for waiting time instead of guessing
  if (
    (groqRes.intent === 'report' || resolvedCrowdLevel !== null) &&
    matchedLoc &&
    resolvedWaitMinutes === null
  ) {
    const askWaitMsg = resolvedCrowdLevel
      ? `Got it — ${matchedLoc.name} is ${levelLabel(resolvedCrowdLevel)}. Approximately how many minutes is the waiting time?`
      : `Got it, ${matchedLoc.name}. Approximately how many minutes is the waiting time right now?`;

    return {
      intent: 'clarify',
      replyText: askWaitMsg,
      speakText: askWaitMsg,
      matchedLocationId: matchedLoc.id,
      pending: {
        locationId: matchedLoc.id,
        intent: 'report',
        crowdLevel: resolvedCrowdLevel ?? undefined,
        note: req.pending?.note ? `${req.pending.note}; ${text}` : text,
      },
      usedModel: groqRes.usedModel,
    };
  }

  const candidates = groqRes.candidateLocationIds
    .map((id) => locations.find((l) => l.id === id))
    .filter((l): l is LocationRecord => Boolean(l))
    .map((l) => ({ id: l.id, name: l.name }));

  const nextPending: VoicePendingState = {
    locationId: matchedLoc?.id,
    intent:
      resolvedCrowdLevel !== null || resolvedWaitMinutes !== null
        ? 'report'
        : req.pending?.intent,
    crowdLevel: resolvedCrowdLevel ?? undefined,
    waitMinutes: resolvedWaitMinutes ?? undefined,
    note: req.pending?.note ? `${req.pending.note}; ${text}` : text,
  };

  return {
    intent: 'clarify',
    replyText: groqRes.replyText,
    speakText: groqRes.replyText,
    matchedLocationId: matchedLoc?.id,
    candidateLocations: candidates.length > 0 ? candidates : undefined,
    pending: nextPending,
    usedModel: groqRes.usedModel,
  };
}
