import crypto from 'node:crypto';
import type {
  LanguageCode,
  LocationCategory,
  LocationRecord,
  LocationSummary,
  QueueReport,
  VoiceDraftReport,
  VoiceInterpretRequest,
  VoiceInterpretResponse,
} from '../shared/types.js';
import { db, getAllLocations } from './db.js';
import { buildLocationSummaries, evaluateNewReport } from './intelligence.js';

const STRINGS: Record<
  LanguageCode,
  {
    greeting: string;
    unclear: string;
    askPlace: string;
    askDept: (place: string) => string;
    askMetrics: string;
    askPeopleOnly: (wait: number) => string;
    askWaitOnly: (people: number) => string;
    confirmReport: (
      people: number,
      dept: string,
      place: string,
      wait: number
    ) => string;
    reportSaved: (place: string, statusNote: string) => string;
    cancelled: string;
    askClarifyPlace: string;
  }
> = {
  en: {
    greeting:
      'Welcome to QueueLess! Would you like to report a queue or check waiting times nearby?',
    unclear: "Sorry, I couldn't hear that clearly. Could you please repeat?",
    askPlace: 'Which place are you currently visiting?',
    askDept: (place) =>
      `Got it, ${place}. Which department or service are you waiting for?`,
    askMetrics:
      'Approximately how many people are waiting, and what is the estimated waiting time?',
    askPeopleOnly: (wait) =>
      `I noted an estimated wait of ${wait} minutes. Approximately how many people are in the queue?`,
    askWaitOnly: (people) =>
      `I noted around ${people} people waiting. What is the estimated waiting time in minutes?`,
    confirmReport: (people, dept, place, wait) =>
      `I understood that ${people} people are waiting at the ${dept} of ${place}, with an estimated waiting time of ${wait} minutes. Shall I submit this report?`,
    reportSaved: (place, statusNote) =>
      `Thank you! Your queue report for ${place} has been saved and live predictions have been updated.${statusNote}`,
    cancelled:
      'No problem, I cancelled that report. Would you like to report another queue or check waiting times nearby?',
    askClarifyPlace:
      "I couldn't match that place name yet. Could you repeat the hospital, office, bank, or restaurant name?",
  },
  ta: {
    greeting:
      'QueueLess-க்கு வரவேற்கிறோம்! நீங்கள் வரிசை நிலவரத்தை பதிவு செய்ய விரும்புகிறீர்களா அல்லது அருகிலுள்ள காத்திருப்பு நேரத்தை அறிய விரும்புகிறீர்களா?',
    unclear: 'மன்னிக்கவும், தெளிவாகக் கேட்கவில்லை. தயவுசெய்து மீண்டும் சொல்லுங்கள்.',
    askPlace: 'நீங்கள் தற்போது எந்த இடத்திற்குச் சென்றுள்ளீர்கள்?',
    askDept: (place) =>
      `சரி, ${place}. எந்த பிரிவு அல்லது சேவைக்காகக் காத்திருக்கிறீர்கள்?`,
    askMetrics:
      'சுமார் எத்தனை பேர் காத்திருக்கிறார்கள், எவ்வளவு நிமிடங்கள் ஆகும்?',
    askPeopleOnly: (wait) =>
      `சுமார் ${wait} நிமிடங்கள் எனப் புரிந்துகொண்டேன். வரிசையில் எத்தனை பேர் உள்ளனர்?`,
    askWaitOnly: (people) =>
      `சுமார் ${people} பேர் எனப் புரிந்துகொண்டேன். எவ்வளவு நிமிடங்கள் காத்திருக்க வேண்டும்?`,
    confirmReport: (people, dept, place, wait) =>
      `${place} - ${dept} பிரிவில் ${people} பேர் காத்திருப்பதாகவும், சுமார் ${wait} நிமிடங்கள் ஆகும் எனவும் புரிந்துகொண்டேன். இதை சமர்ப்பிக்கலாமா?`,
    reportSaved: (place, statusNote) =>
      `நன்றி! ${place} பற்றிய உங்கள் தகவல் சேமிக்கப்பட்டது மற்றும் கணிப்புகள் புதுப்பிக்கப்பட்டன.${statusNote}`,
    cancelled:
      'சரி, ரத்து செய்யப்பட்டது. வேறு இடத்தைப் பதிவு செய்ய வேண்டுமா அல்லது காத்திருப்பு நேரத்தை பார்க்க வேண்டுமா?',
    askClarifyPlace:
      'அந்த இடத்தின் பெயர் தெளிவாக இல்லை. மருத்துவமனை, அலுவலகம், வங்கி அல்லது உணவகத்தின் பெயரை மீண்டும் சொல்லுங்கள்.',
  },
  hi: {
    greeting:
      'QueueLess में आपका स्वागत है! क्या आप कतार की स्थिति रिपोर्ट करना चाहते हैं या आस-पास का प्रतीक्षा समय जानना चाहते हैं?',
    unclear: 'माफ़ कीजिए, मैं स्पष्ट नहीं सुन सका। कृपया फिर से बोलिए?',
    askPlace: 'आप अभी किस स्थान पर हैं?',
    askDept: (place) =>
      `ठीक है, ${place}। आप किस विभाग या काउंटर के लिए इंतज़ार कर रहे हैं?`,
    askMetrics:
      'लगभग कितने लोग इंतज़ार कर रहे हैं, और अनुमानित प्रतीक्षा समय कितना है?',
    askPeopleOnly: (wait) =>
      `मैंने ${wait} मिनट का समय समझा। कृपया बताएं लगभग कितने लोग कतार में हैं?`,
    askWaitOnly: (people) =>
      `मैंने लगभग ${people} लोग समझे। अनुमानित प्रतीक्षा समय कितने मिनट है?`,
    confirmReport: (people, dept, place, wait) =>
      `मैंने समझा कि ${place} के ${dept} में ${people} लोग इंतज़ार कर रहे हैं और समय लगभग ${wait} मिनट है। क्या मैं यह रिपोर्ट सबमिट करूं?`,
    reportSaved: (place, statusNote) =>
      `धन्यवाद! ${place} के लिए आपकी रिपोर्ट सेव हो गई है और अनुमान अपडेट कर दिए गए हैं।${statusNote}`,
    cancelled:
      'ठीक है, रिपोर्ट रद्द कर दी गई है। क्या आप कोई अन्य कतार रिपोर्ट करना या समय जांचना चाहते हैं?',
    askClarifyPlace:
      'मैं स्थान का नाम पहचान नहीं सका। कृपया अस्पताल, कार्यालय, बैंक या रेस्तरां का नाम दोहराएं।',
  },
  te: {
    greeting:
      'QueueLess కు స్వాగతం! మీరు క్యూ సమాచారాన్ని నివేదించాలనుకుంటున్నారా లేదా దగ్గరలోని వేచి ఉండే సమయాన్ని తెలుసుకోవాలనుకుంటున్నారా?',
    unclear: 'క్షమించండి, నాకు స్పష్టంగా వినిపించలేదు. దయచేసి మళ్లీ చెప్పగలరా?',
    askPlace: 'మీరు ప్రస్తుతం ఏ ప్రదేశానికి వెళ్లారు?',
    askDept: (place) =>
      `సరే, ${place}. మీరు ఏ విభాగం లేదా కౌంటర్ వద్ద వేచి ఉన్నారు?`,
    askMetrics:
      'సుమారు ఎంతమంది వేచి ఉన్నారు, మరియు ఎంత సమయం పట్టవచ్చు?',
    askPeopleOnly: (wait) =>
      `సుమారు ${wait} నిమిషాలు అని అర్థమైంది. క్యూలో ఎంతమంది ఉన్నారో చెప్పగలరా?`,
    askWaitOnly: (people) =>
      `సుమారు ${people} మంది అని అర్థమైంది. వేచి ఉండే సమయం ఎన్ని నిమిషాలు?`,
    confirmReport: (people, dept, place, wait) =>
      `${place} లోని ${dept} వద్ద ${people} మంది వేచి ఉన్నారని, సుమారు ${wait} నిమిషాలు పడుతుందని అర్థమైంది. ఈ నివేదికను సమర్పించమంటారా?`,
    reportSaved: (place, statusNote) =>
      `ధన్యవాదాలు! ${place} కోసం మీ నివేదిక సేవ్ చేయబడింది మరియు అంచనాలు నవీకరించబడ్డాయి.${statusNote}`,
    cancelled:
      'సరే, నివేదిక రద్దు చేయబడింది. మీరు వేరే క్యూను నివేదించాలనుకుంటున్నారా లేదా సమయాన్ని తనిఖీ చేయాలనుకుంటున్నారా?',
    askClarifyPlace:
      'ఆ ప్రదేశం పేరు స్పష్టంగా లేదు. దయచేసి ఆసుపత్రి, కార్యాలయం, బ్యాంక్ లేదా రెస్టారెంట్ పేరును మళ్లీ చెప్పండి.',
  },
};

const WORD_NUMBERS: Record<string, number> = {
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
  hundred: 100,
  half: 30,
  // Tamil / Hindi / Telugu common spoken numbers
  pathu: 10,
  irupathu: 20,
  muppathu: 30,
  naapathu: 40,
  ambathu: 50,
  das: 10,
  bees: 20,
  tees: 30,
  chalis: 40,
  pachas: 50,
  padi: 10,
  iravai: 20,
  muppai: 30,
  nalabhai: 40,
  yaabhai: 50,
};

function isNoiseOrUnclear(text: string, confidence?: number): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return true;
  if (confidence !== undefined && confidence > 0 && confidence < 0.45) return true;
  const cleaned = trimmed.toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF\u0900-\u097F\u0C00-\u0C7F\s]/g, '').trim();
  if (!cleaned) return true;
  const fillers = new Set(['uh', 'um', 'hmm', 'hm', 'err', 'ah', 'noise', 'static', 'unclear']);
  if (fillers.has(cleaned)) return true;
  return false;
}

function detectCodeSwitching(text: string): string[] {
  const langs = new Set<string>();
  if (/[a-zA-Z]/.test(text)) langs.add('English');
  if (/[\u0B80-\u0BFF]|\b(iruku|irukanga|peru|mani|aagum|kootam|la|dhaan|enna|evlo|romba)\b/i.test(text)) {
    langs.add('Tamil/Tanglish');
  }
  if (/[\u0900-\u097F]|\b(mein|hain|log|kitna|bheed|samay|lagbhag|hai|kya|abhi|kam)\b/i.test(text)) {
    langs.add('Hindi/Hinglish');
  }
  if (/[\u0C00-\u0C7F]|\b(daggara|mandi|unnaru|enta|samayam|ekkuva|takkuva|undi|lo)\b/i.test(text)) {
    langs.add('Telugu/Tenglish');
  }
  return Array.from(langs);
}

function matchLocation(text: string, locations: LocationRecord[]): LocationRecord | null {
  const lower = text.toLowerCase();
  let best: { loc: LocationRecord; score: number } | null = null;

  for (const loc of locations) {
    const candidates = [loc.name, ...loc.aliases];
    let locBest = 0;

    for (const cand of candidates) {
      const cLower = cand.toLowerCase();
      if (lower.includes(cLower)) {
        locBest = Math.max(locBest, cLower.length + 20);
      } else {
        const tokens = cLower.split(/\s+/).filter((t) => t.length >= 2);
        const hits = tokens.filter((t) => lower.includes(t)).length;
        if (hits > 0) {
          const ratio = hits / tokens.length;
          if (ratio >= 0.5) {
            locBest = Math.max(locBest, hits * 8 + ratio * 10);
          }
        }
      }
    }

    if (locBest > 0 && (!best || locBest > best.score)) {
      best = { loc, score: locBest };
    }
  }

  return best ? best.loc : null;
}

function matchDepartment(text: string, loc?: LocationRecord): string | undefined {
  const lower = text.toLowerCase();
  const synonymMap: Array<[RegExp, string]> = [
    [/\b(reg|registration|register|counter|பதிவு)\b/i, 'Registration counter'],
    [/\b(opd|outpatient|doctor|general)\b/i, 'General OPD'],
    [/\b(pharm|medicine|tablet|marundhu|dawai|medical)\b/i, 'Pharmacy'],
    [/\b(x-?ray|lab|scan|blood|diagnostic)\b/i, 'X-Ray & Lab'],
    [/\b(licen[cs]e|renewal|ll|dl)\b/i, 'License Renewal'],
    [/\b(vehicle|rc|bike|car)\b/i, 'Vehicle Registration'],
    [/\b(driving|test|track)\b/i, 'Driving Test'],
    [/\b(document|verification|passport)\b/i, 'Document Verification'],
    [/\b(biometric|photo|finger)\b/i, 'Biometrics Counter'],
    [/\b(cash|withdraw|deposit|teller)\b/i, 'Cash Counter'],
    [/\b(passbook|kyc|account)\b/i, 'Passbook & KYC'],
    [/\b(dine|dining|table|family|seat|eating)\b/i, 'Family Dining'],
    [/\b(parcel|takeaway|take away|pack)\b/i, 'Parcel Counter'],
  ];

  if (loc) {
    for (const dept of loc.departments) {
      const dLower = dept.toLowerCase();
      if (lower.includes(dLower)) return dept;
      const dTokens = dLower.split(/\s+/).filter((t) => t.length >= 3);
      if (dTokens.some((t) => lower.includes(t))) return dept;
    }
  }

  for (const [regex, mapped] of synonymMap) {
    if (regex.test(lower)) {
      if (loc) {
        const similar = loc.departments.find((d) =>
          d.toLowerCase().includes(mapped.split(' ')[0].toLowerCase())
        );
        if (similar) return similar;
      }
      return mapped;
    }
  }

  return undefined;
}

function extractMetrics(text: string): { queueSize?: number; waitMinutes?: number } {
  let normalized = text.toLowerCase();

  // Replace common word numbers
  for (const [word, num] of Object.entries(WORD_NUMBERS)) {
    normalized = normalized.replace(new RegExp(`\\b${word}\\b`, 'g'), String(num));
  }

  let queueSize: number | undefined;
  let waitMinutes: number | undefined;

  // People / queue size patterns (English + Tamil + Hindi + Telugu)
  const peopleRegex =
    /(?:around|about|approx(?:imately)?|nearly|lagbhag|sumar)?\s*(\d+)\s*(?:people|persons|ppl|members|patients|customers|peru|per|log|mandi|ஜனம்|பேர்|लोग|మంది)/i;
  const peopleMatch = normalized.match(peopleRegex);
  if (peopleMatch) {
    queueSize = parseInt(peopleMatch[1], 10);
  }

  // Wait time in hours
  const hourRegex = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|mani\s*neram|ghante?|ganta(?:lu)?)/i;
  const hourMatch = normalized.match(hourRegex);
  if (hourMatch) {
    waitMinutes = Math.round(parseFloat(hourMatch[1]) * 60);
  }

  // Wait time in minutes
  const minRegex =
    /(\d+)\s*(?:minutes?|mins?|min|nimisham|nimidam|mint|निमिष|मिनट|నిమిషాలు)/i;
  const minMatch = normalized.match(minRegex);
  if (minMatch) {
    waitMinutes = parseInt(minMatch[1], 10);
  }

  // Half an hour / arai mani / aadha ghanta
  if (
    waitMinutes === undefined &&
    /\b(half\s*(?:an)?\s*hour|arai\s*mani|aadha\s*ghanta|ara\s*ganta)\b/i.test(normalized)
  ) {
    waitMinutes = 30;
  }

  // Fallback: if user just typed two bare numbers like "30, 40" or "30 and 40"
  if (queueSize === undefined && waitMinutes === undefined) {
    const bareNums = normalized.match(/\b\d+\b/g);
    if (bareNums && bareNums.length === 2) {
      queueSize = parseInt(bareNums[0], 10);
      waitMinutes = parseInt(bareNums[1], 10);
    }
  }

  return { queueSize, waitMinutes };
}

function isAffirmative(text: string): boolean {
  return /\b(yes|yeah|yep|yup|confirm|submit|ok|okay|sure|go ahead|save|ஆம்|சரி|हाँ|जी|हां|सही|అవును|సరే)\b/i.test(
    text
  );
}

function isNegative(text: string): boolean {
  return /\b(no|nope|cancel|stop|wrong|edit|change|இல்லை|வேண்டாம்|नहीं|गलत|వద్దు|కాదు)\b/i.test(
    text
  );
}

function detectCategoryQuery(text: string): LocationCategory | null {
  if (/\b(hospital|clinic|medical|doctor|மருத்துவமனை|अस्पताल|ఆసుపత్రి)\b/i.test(text)) {
    return 'hospital';
  }
  if (/\b(rto|passport|taluk|government|govt|office|அலுவலகம்|सरकारी|కార్యాలయం)\b/i.test(text)) {
    return 'government';
  }
  if (/\b(bank|sbi|indian bank|atm|வங்கி|बैंक|బ్యాంక్)\b/i.test(text)) {
    return 'bank';
  }
  if (/\b(restaurant|hotel|food|lunch|dinner|tiffin|eat|உணவகம்|रेस्तरां|రెస్టారెంట్)\b/i.test(text)) {
    return 'restaurant';
  }
  return null;
}

function buildCheckReply(
  text: string,
  language: LanguageCode,
  summaries: LocationSummary[],
  locations: LocationRecord[]
): { replyText: string; matchedLocations: LocationSummary[] } {
  const matchedLoc = matchLocation(text, locations);
  const category = detectCategoryQuery(text);
  const asksShortest =
    /\b(short(?:est)?|fast(?:est)?|least|less\s*crowd|low(?:est)?|kam|takkuva|kammi)\b/i.test(
      text
    );

  let relevant: LocationSummary[] = [];
  if (matchedLoc) {
    const found = summaries.find((s) => s.id === matchedLoc.id);
    if (found) relevant = [found];
  } else if (category) {
    relevant = summaries.filter((s) => s.category === category);
  } else {
    relevant = summaries.filter((s) => s.overallWaitMinutes !== null);
  }

  relevant.sort((a, b) => {
    const wa = a.overallWaitMinutes ?? a.predicted30Min ?? 999;
    const wb = b.overallWaitMinutes ?? b.predicted30Min ?? 999;
    return asksShortest ? wa - wb : a.distanceKm - b.distanceKm;
  });

  if (relevant.length === 0) {
    return {
      replyText:
        language === 'ta'
          ? 'தற்போது அந்த இடத்திற்கு சமீபத்திய தகவல்கள் இல்லை.'
          : language === 'hi'
            ? 'फिलहाल उस स्थान के लिए कोई ताज़ा रिपोर्ट उपलब्ध नहीं है।'
            : language === 'te'
              ? 'ప్రస్తుతం ఆ ప్రదేశానికి తాజా నివేదికలు లేవు.'
              : 'I could not find recent reports for that query. Try asking about hospitals, RTO, banks, or restaurants nearby.',
      matchedLocations: [],
    };
  }

  const top = relevant[0];
  const waitStr =
    top.overallWaitMinutes !== null
      ? `${top.overallWaitMinutes} minutes`
      : 'no recent community report';
  const freshStr =
    top.freshestMinutesAgo !== null
      ? `reported ${top.freshestMinutesAgo} mins ago`
      : 'no fresh reports';
  const pred30 =
    top.predicted30Min !== null ? `~${top.predicted30Min} minutes` : 'unavailable';
  const pred60 =
    top.predicted60Min !== null ? `~${top.predicted60Min} minutes` : 'unavailable';

  const altText =
    top.alternatives.length > 0
      ? ` Nearby faster alternative: ${top.alternatives[0].name} (${top.alternatives[0].reportedWaitMinutes ?? top.alternatives[0].predicted30Min} mins, ${top.alternatives[0].distanceKm} km away).`
      : '';

  const prefix = asksShortest && !matchedLoc
    ? `The shortest waiting time right now is at ${top.name}. `
    : '';

  const replyEn = `${prefix}Community-reported waiting time at ${top.name} is ${waitStr} (${freshStr}, ${top.confidenceLevel} confidence). AI predicts ${pred30} in 30 minutes and ${pred60} in 60 minutes (${top.predictionConfidence} prediction confidence). Best time to visit: ${top.bestVisitWindow}.${altText}`;

  if (language === 'ta') {
    return {
      replyText: `${top.name}: சமூக அறிக்கை காத்திருப்பு நேரம் ${waitStr} (${top.confidenceLevel} நம்பகத்தன்மை). AI கணிப்பு: 30 நிமிடத்தில் ${pred30}, 60 நிமிடத்தில் ${pred60}.${altText}`,
      matchedLocations: relevant.slice(0, 4),
    };
  }
  if (language === 'hi') {
    return {
      replyText: `${top.name}: समुदाय द्वारा रिपोर्ट किया गया समय ${waitStr} (${top.confidenceLevel} भरोसा)। AI अनुमान: 30 मिनट में ${pred30}, 60 मिनट में ${pred60}।${altText}`,
      matchedLocations: relevant.slice(0, 4),
    };
  }
  if (language === 'te') {
    return {
      replyText: `${top.name}: కమ్యూనిటీ నివేదించిన సమయం ${waitStr} (${top.confidenceLevel} నమ్మకం). AI అంచనా: 30 నిమిషాల్లో ${pred30}, 60 నిమిషాల్లో ${pred60}.${altText}`,
      matchedLocations: relevant.slice(0, 4),
    };
  }

  return {
    replyText: replyEn,
    matchedLocations: relevant.slice(0, 4),
  };
}

export function interpretVoiceInput(req: VoiceInterpretRequest): VoiceInterpretResponse {
  const { text, language, step, draft, sessionId, speechConfidence, userLat, userLng } = req;
  const t = STRINGS[language] ?? STRINGS.en;
  const detectedLanguages = detectCodeSwitching(text);

  if (isNoiseOrUnclear(text, speechConfidence)) {
    return {
      nextStep: step,
      replyText: t.unclear,
      draft,
      needsRepeat: true,
      detectedIntent: 'unclear',
      detectedLanguages,
    };
  }

  const locations = getAllLocations();
  const matchedLoc = matchLocation(text, locations);
  const currentLoc =
    matchedLoc ??
    (draft.locationId ? locations.find((l) => l.id === draft.locationId) : undefined);

  const matchedDept = matchDepartment(text, currentLoc);
  const metrics = extractMetrics(text);

  // Handle confirmation step first
  if (step === 'report_confirm') {
    if (isAffirmative(text)) {
      if (
        draft.locationId &&
        draft.department &&
        draft.queueSize !== undefined &&
        draft.waitMinutes !== undefined
      ) {
        const evalRes = evaluateNewReport({
          locationId: draft.locationId,
          department: draft.department,
          queueSize: draft.queueSize,
          waitMinutes: draft.waitMinutes,
          sessionId,
        });

        const id = `rep-${crypto.randomUUID().slice(0, 8)}`;
        const createdAt = new Date().toISOString();

        db.prepare(
          `INSERT INTO queue_reports
           (id, location_id, department, queue_size, wait_minutes, language, raw_text, source, session_id, status, flag_reason, is_demo, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'voice', ?, ?, ?, 0, ?)`
        ).run(
          id,
          draft.locationId,
          draft.department,
          draft.queueSize,
          draft.waitMinutes,
          language,
          draft.rawText ?? text,
          sessionId,
          evalRes.status,
          evalRes.flagReason,
          createdAt
        );

        const submittedReport: QueueReport = {
          id,
          locationId: draft.locationId,
          locationName: draft.locationName,
          department: draft.department,
          queueSize: draft.queueSize,
          waitMinutes: draft.waitMinutes,
          language,
          rawText: draft.rawText ?? text,
          source: 'voice',
          sessionId,
          status: evalRes.status,
          flagReason: evalRes.flagReason,
          isDemo: false,
          createdAt,
        };

        const statusNote =
          evalRes.status === 'valid'
            ? ''
            : ` (Note: Marked as ${evalRes.status.replace('_', ' ')} — ${evalRes.flagReason})`;

        return {
          nextStep: 'greeting',
          replyText: t.reportSaved(draft.locationName ?? 'the location', statusNote),
          draft: {},
          submittedReport,
          detectedIntent: 'confirm',
          detectedLanguages,
        };
      }
    }

    if (isNegative(text)) {
      return {
        nextStep: 'greeting',
        replyText: t.cancelled,
        draft: {},
        detectedIntent: 'cancel',
        detectedLanguages,
      };
    }
  }

  // Merge any newly extracted entities into draft
  const nextDraft: VoiceDraftReport = {
    ...draft,
    locationId: currentLoc?.id ?? draft.locationId,
    locationName: currentLoc?.name ?? draft.locationName,
    department: matchedDept ?? draft.department,
    queueSize: metrics.queueSize ?? draft.queueSize,
    waitMinutes: metrics.waitMinutes ?? draft.waitMinutes,
    rawText: draft.rawText ? `${draft.rawText} | ${text}` : text,
  };

  // Detect intent if in greeting or check_query
  const wantsReport =
    /\b(report|submit|add|update|log|waiting at|i am at|i'm at|பதிவு|அறிக்கை|रिपोर्ट|बता|నివేదించు)\b/i.test(
      text
    ) ||
    (metrics.queueSize !== undefined && metrics.waitMinutes !== undefined);

  const wantsCheck =
    /\b(check|shortest|crowded|crowd|how long|which|wait(?:ing)?\s*time|near(?:by)?|status|எவ்வளவு|கூட்டம்|कितना|भीड़|ఎంత|రద్దీ)\b/i.test(
      text
    );

  // If user is in greeting or check_query and clearly asks a check question (without giving report metrics)
  if ((step === 'greeting' || step === 'check_query') && wantsCheck && !wantsReport) {
    const summaries = buildLocationSummaries(userLat, userLng);
    const checkRes = buildCheckReply(text, language, summaries, locations);
    return {
      nextStep: 'check_query',
      replyText: checkRes.replyText,
      draft: {},
      matchedLocations: checkRes.matchedLocations,
      detectedIntent: 'check',
      detectedLanguages,
    };
  }

  // If user just said "report" in greeting without entities
  if (step === 'greeting' && wantsReport && !nextDraft.locationId) {
    return {
      nextStep: 'report_place',
      replyText: t.askPlace,
      draft: nextDraft,
      detectedIntent: 'report',
      detectedLanguages,
    };
  }

  // Step progression for reporting (supports both step-by-step and one-shot!)
  if (!nextDraft.locationId) {
    return {
      nextStep: 'report_place',
      replyText: step === 'report_place' ? t.askClarifyPlace : t.askPlace,
      draft: nextDraft,
      needsClarification: step === 'report_place',
      detectedIntent: 'report',
      detectedLanguages,
    };
  }

  if (!nextDraft.department) {
    return {
      nextStep: 'report_department',
      replyText: t.askDept(nextDraft.locationName ?? ''),
      draft: nextDraft,
      detectedIntent: 'report',
      detectedLanguages,
    };
  }

  if (nextDraft.queueSize === undefined && nextDraft.waitMinutes === undefined) {
    return {
      nextStep: 'report_metrics',
      replyText: t.askMetrics,
      draft: nextDraft,
      detectedIntent: 'report',
      detectedLanguages,
    };
  }

  if (nextDraft.queueSize === undefined && nextDraft.waitMinutes !== undefined) {
    return {
      nextStep: 'report_metrics',
      replyText: t.askPeopleOnly(nextDraft.waitMinutes),
      draft: nextDraft,
      needsClarification: true,
      detectedIntent: 'report',
      detectedLanguages,
    };
  }

  if (nextDraft.queueSize !== undefined && nextDraft.waitMinutes === undefined) {
    return {
      nextStep: 'report_metrics',
      replyText: t.askWaitOnly(nextDraft.queueSize),
      draft: nextDraft,
      needsClarification: true,
      detectedIntent: 'report',
      detectedLanguages,
    };
  }

  // All 4 fields present -> Step 4 Confirmation
  return {
    nextStep: 'report_confirm',
    replyText: t.confirmReport(
      nextDraft.queueSize!,
      nextDraft.department!,
      nextDraft.locationName!,
      nextDraft.waitMinutes!
    ),
    draft: nextDraft,
    confirmationRequired: true,
    detectedIntent: 'report',
    detectedLanguages,
  };
}
