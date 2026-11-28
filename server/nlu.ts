import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  CounterStatus,
  LanguageCode,
  LocationCategory,
  LocationRecord,
  LocationSummary,
  QueueReport,
  RtoChecklistItem,
  VoiceDraftReport,
  VoiceInterpretRequest,
  VoiceInterpretResponse,
} from '../shared/types.js';
import {
  db,
  getAllLocations,
  upsertStaffCounterUpdate,
} from './db.js';
import {
  buildLocationSummaries,
  computeCitizenTokenEstimate,
  evaluateNewReport,
} from './intelligence.js';

const CHECKLIST_PATH = path.resolve(process.cwd(), 'data', 'rto-checklist.json');

export function loadChecklists(): RtoChecklistItem[] {
  try {
    const raw = fs.readFileSync(CHECKLIST_PATH, 'utf-8');
    return JSON.parse(raw) as RtoChecklistItem[];
  } catch {
    return [];
  }
}

const STRINGS: Record<
  LanguageCode,
  {
    greeting: string;
    unclear: string;
    fragment: string;
    outOfScope: string;
    askPlace: string;
    askDept: (place: string) => string;
    askDisambiguate: (opts: string[]) => string;
    askMetrics: string;
    askPeopleOnly: (wait: number) => string;
    askWaitOnly: (people: number) => string;
    confirmReport: (people: number, dept: string, place: string, wait: number) => string;
    reportSaved: (place: string, statusNote: string) => string;
    cancelled: string;
    askClarifyPlace: string;
    staffUpdated: (place: string, counter: string, dept: string, token: number | null, status: CounterStatus, note: string | null) => string;
    staffUnclear: string;
    citizenEstimateReply: (
      place: string,
      dept: string,
      myToken: number,
      currentToken: number,
      tokensAhead: number,
      rangeText: string,
      status: CounterStatus | null
    ) => string;
  }
> = {
  en: {
    greeting:
      'Welcome to QueueLess! Tell me your token number, ask for RTO documents, or report a queue.',
    unclear: "Sorry, I couldn't hear that clearly. Could you please repeat?",
    fragment:
      'It sounds like your sentence was cut off. Please finish what you were saying (for example, your place, token number, or service).',
    outOfScope:
      'I can help you check your token turn, update staff counters, list Coimbatore RTO documents, or report/check queue wait times.',
    askPlace: 'Which place are you currently visiting?',
    askDept: (place) =>
      `Got it, ${place}. Which department or service are you waiting for?`,
    askDisambiguate: (opts) =>
      `Did you mean ${opts.join(' or ')}?`,
    askMetrics:
      'Approximately how many people are waiting, and what is the estimated waiting time?',
    askPeopleOnly: (wait) =>
      `I noted ${wait} minutes. Approximately how many people are waiting?`,
    askWaitOnly: (people) =>
      `I noted ${people} people waiting. What is the estimated waiting time?`,
    confirmReport: (people, dept, place, wait) =>
      `I understood ${people} people waiting at ${dept} of ${place}, with an estimated wait of ${wait} minutes. Shall I submit this report?`,
    reportSaved: (place, statusNote) =>
      `Thank you! Your report for ${place} is saved and estimates have been updated.${statusNote}`,
    cancelled:
      'Cancelled. You can check a token, ask for RTO documents, or report another queue.',
    askClarifyPlace:
      "I couldn't match that place name. Please say the hospital, RTO, bank, or restaurant name.",
    staffUpdated: (place, counter, dept, token, status, note) =>
      status === 'open'
        ? `Updated ${place} (${dept}, ${counter}): now serving token ${token}.`
        : `Updated ${place} (${dept}, ${counter}): status set to ${status}${note ? ` (${note})` : ''}.`,
    staffUnclear:
      'Please say the counter/department and token number or status, e.g. "Counter 3 serving token 45" or "Counter 2 closed for lunch".',
    citizenEstimateReply: (place, dept, myToken, currentToken, tokensAhead, rangeText, status) => {
      const breakNote =
        status && status !== 'open' ? ` Note: counter is currently on ${status}.` : '';
      return tokensAhead === 0
        ? `Your token ${myToken} at ${place} (${dept}) is ready or being served now (current token: ${currentToken}).${breakNote}`
        : `At ${place} (${dept}), now serving token ${currentToken}. With token ${myToken} (${tokensAhead} ahead), your estimated wait is about ${rangeText}.${breakNote}`;
    },
  },
  ta: {
    greeting:
      'QueueLess-க்கு வரவேற்கிறோம்! உங்கள் டோக்கன் எண், RTO ஆவணங்கள் அல்லது வரிசை நேரத்தைக் கேளுங்கள்.',
    unclear: 'மன்னிக்கவும், தெளிவாகக் கேட்கவில்லை. தயவுசெய்து மீண்டும் சொல்லுங்கள்.',
    fragment:
      'உங்கள் வாக்கியம் முழுமையடையவில்லை. இடம், டோக்கன் எண் அல்லது சேவையை முழுமையாகச் சொல்லுங்கள்.',
    outOfScope:
      'நான் உங்கள் டோக்கன் நேரம், கவுண்டர் நிலை, RTO ஆவணப் பட்டியல் மற்றும் வரிசை நேரத்தைச் சரிபார்க்க உதவ முடியும்.',
    askPlace: 'நீங்கள் தற்போது எந்த இடத்திற்குச் சென்றுள்ளீர்கள்?',
    askDept: (place) => `சரி, ${place}. எந்த பிரிவு அல்லது சேவைக்காகக் காத்திருக்கிறீர்கள்?`,
    askDisambiguate: (opts) => `நீங்கள் ${opts.join(' அல்லது ')} எதைக் குறிப்பிடுகிறீர்கள்?`,
    askMetrics: 'சுமார் எத்தனை பேர் காத்திருக்கிறார்கள், எவ்வளவு நேரம் ஆகும்?',
    askPeopleOnly: (wait) => `${wait} நிமிடங்கள் எனப் புரிந்துகொண்டேன். எத்தனை பேர் வரிசையில் உள்ளனர்?`,
    askWaitOnly: (people) => `${people} பேர் எனப் புரிந்துகொண்டேன். காத்திருப்பு நேரம் எவ்வளவு?`,
    confirmReport: (people, dept, place, wait) =>
      `${place} - ${dept} பிரிவில் ${people} பேர், சுமார் ${wait} நிமிடங்கள் எனப் புரிந்துகொண்டேன். சமர்ப்பிக்கலாமா?`,
    reportSaved: (place, statusNote) =>
      `நன்றி! ${place} தகவல் சேமிக்கப்பட்டது.${statusNote}`,
    cancelled: 'ரத்து செய்யப்பட்டது. வேறு டோக்கன் அல்லது இடத்தைக் கேட்கலாம்.',
    askClarifyPlace: 'இடத்தின் பெயர் தெளிவாக இல்லை. மருத்துவமனை அல்லது RTO பெயரைச் சொல்லுங்கள்.',
    staffUpdated: (place, counter, dept, token, status, note) =>
      status === 'open'
        ? `${place} (${dept}, ${counter}) புதுப்பிக்கப்பட்டது: தற்போது டோக்கன் ${token}.`
        : `${place} (${dept}, ${counter}) நிலை: ${status}${note ? ` (${note})` : ''}.`,
    staffUnclear:
      'கவுண்டர் மற்றும் டோக்கன் எண்ணைச் சொல்லுங்கள். எ.கா: "Counter 3 serving token 45".',
    citizenEstimateReply: (place, dept, myToken, currentToken, tokensAhead, rangeText, status) => {
      const breakNote = status && status !== 'open' ? ` (கவுண்டர் நிலை: ${status})` : '';
      return tokensAhead === 0
        ? `${place} (${dept})-ல் உங்கள் டோக்கன் ${myToken} இப்போது அழைக்கப்படுகிறது (நடப்பு டோக்கன்: ${currentToken}).${breakNote}`
        : `${place} (${dept})-ல் நடப்பு டோக்கன் ${currentToken}. உங்கள் டோக்கன் ${myToken} (${tokensAhead} பேர் முன்) — சுமார் ${rangeText} காத்திருக்க வேண்டும்.${breakNote}`;
    },
  },
  hi: {
    greeting:
      'QueueLess में आपका स्वागत है! अपना टोकन नंबर बताएं, RTO दस्तावेज़ पूछें, या कतार की स्थिति जांचें।',
    unclear: 'माफ़ कीजिए, मैं स्पष्ट नहीं सुन सका। कृपया फिर से बोलिए?',
    fragment:
      'आपकी बात अधूरी रह गई। कृपया स्थान, टोकन नंबर या सेवा का नाम पूरा बताएं।',
    outOfScope:
      'मैं टोकन अनुमान, स्टाफ काउंटर अपडेट, RTO दस्तावेज़ सूची और कतार समय बताने में मदद कर सकता हूँ।',
    askPlace: 'आप अभी किस स्थान पर हैं?',
    askDept: (place) => `ठीक है, ${place}। आप किस विभाग या सेवा के लिए इंतज़ार कर रहे हैं?`,
    askDisambiguate: (opts) => `क्या आपका मतलब ${opts.join(' या ')} से है?`,
    askMetrics: 'लगभग कितने लोग इंतज़ार कर रहे हैं, और अनुमानित समय कितना है?',
    askPeopleOnly: (wait) => `मैंने ${wait} मिनट समझा। लगभग कितने लोग कतार में हैं?`,
    askWaitOnly: (people) => `मैंने ${people} लोग समझे। अनुमानित प्रतीक्षा समय कितना है?`,
    confirmReport: (people, dept, place, wait) =>
      `${place} के ${dept} में ${people} लोग और अनुमानित समय ${wait} मिनट समझा गया। क्या सबमिट करूं?`,
    reportSaved: (place, statusNote) =>
      `धन्यवाद! ${place} की रिपोर्ट सेव हो गई है।${statusNote}`,
    cancelled: 'रद्द कर दिया गया। आप नया टोकन या कतार जांच सकते हैं।',
    askClarifyPlace: 'स्थान का नाम पहचान नहीं सका। कृपया अस्पताल या RTO का नाम दोहराएं।',
    staffUpdated: (place, counter, dept, token, status, note) =>
      status === 'open'
        ? `${place} (${dept}, ${counter}) अपडेट हुआ: अब टोकन ${token} चल रहा है।`
        : `${place} (${dept}, ${counter}) स्थिति: ${status}${note ? ` (${note})` : ''}।`,
    staffUnclear:
      'कृपया काउंटर और टोकन नंबर या स्थिति बोलें, जैसे "Counter 3 serving token 45"।',
    citizenEstimateReply: (place, dept, myToken, currentToken, tokensAhead, rangeText, status) => {
      const breakNote = status && status !== 'open' ? ` (काउंटर स्थिति: ${status})` : '';
      return tokensAhead === 0
        ? `${place} (${dept}) में आपका टोकन ${myToken} अभी चल रहा है (वर्तमान टोकन: ${currentToken})।${breakNote}`
        : `${place} (${dept}) में अभी टोकन ${currentToken} चल रहा है। आपके टोकन ${myToken} (${tokensAhead} आगे) के लिए अनुमानित समय लगभग ${rangeText} है।${breakNote}`;
    },
  },
  te: {
    greeting:
      'QueueLess కు స్వాగతం! మీ టోకెన్ నంబర్ చెప్పండి, RTO పత్రాలు అడగండి, లేదా క్యూ సమయాన్ని తనిఖీ చేయండి.',
    unclear: 'క్షమించండి, నాకు స్పష్టంగా వినిపించలేదు. దయచేసి మళ్లీ చెప్పగలరా?',
    fragment:
      'మీ వాక్యం అసంపూర్తిగా ఉంది. దయచేసి ప్రదేశం, టోకెన్ నంబర్ లేదా సేవను పూర్తిగా చెప్పండి.',
    outOfScope:
      'నేను మీ టోకెన్ సమయం, కౌంటర్ అప్‌డేట్, RTO పత్రాల జాబితా మరియు క్యూ సమయాలను చెప్పగలను.',
    askPlace: 'మీరు ప్రస్తుతం ఏ ప్రదేశానికి వెళ్లారు?',
    askDept: (place) => `సరే, ${place}. మీరు ఏ విభాగం లేదా సేవ కోసం వేచి ఉన్నారు?`,
    askDisambiguate: (opts) => `మీరు ${opts.join(' లేదా ')} అని అంటున్నారా?`,
    askMetrics: 'సుమారు ఎంతమంది వేచి ఉన్నారు, ఎంత సమయం పట్టవచ్చు?',
    askPeopleOnly: (wait) => `${wait} నిమిషాలు అని అర్థమైంది. క్యూలో ఎంతమంది ఉన్నారు?`,
    askWaitOnly: (people) => `${people} మంది అని అర్థమైంది. వేచి ఉండే సమయం ఎంత?`,
    confirmReport: (people, dept, place, wait) =>
      `${place} లోని ${dept} వద్ద ${people} మంది, సుమారు ${wait} నిమిషాలు అని అర్థమైంది. సమర్పించమంటారా?`,
    reportSaved: (place, statusNote) =>
      `ధన్యవాదాలు! ${place} నివేదిక సేవ్ చేయబడింది.${statusNote}`,
    cancelled: 'రద్దు చేయబడింది. మీరు మరో టోకెన్ లేదా క్యూను తనిఖీ చేయవచ్చు.',
    askClarifyPlace: 'ప్రదేశం పేరు స్పష్టంగా లేదు. దయచేసి ఆసుపత్రి లేదా RTO పేరు మళ్లీ చెప్పండి.',
    staffUpdated: (place, counter, dept, token, status, note) =>
      status === 'open'
        ? `${place} (${dept}, ${counter}) అప్‌డేట్ అయింది: ఇప్పుడు టోకెన్ ${token}.`
        : `${place} (${dept}, ${counter}) స్థితి: ${status}${note ? ` (${note})` : ''}.`,
    staffUnclear:
      'దయచేసి కౌంటర్ మరియు టోకెన్ నంబర్ చెప్పండి, ఉదా: "Counter 3 serving token 45".',
    citizenEstimateReply: (place, dept, myToken, currentToken, tokensAhead, rangeText, status) => {
      const breakNote = status && status !== 'open' ? ` (కౌంటర్ స్థితి: ${status})` : '';
      return tokensAhead === 0
        ? `${place} (${dept}) లో మీ టోకెన్ ${myToken} ఇప్పుడు నడుస్తోంది (ప్రస్తుత టोकెన్: ${currentToken}).${breakNote}`
        : `${place} (${dept}) లో ఇప్పుడు టోకెన్ ${currentToken} నడుస్తోంది. మీ టోకెన్ ${myToken} (${tokensAhead} ముందు) కోసం సుమారు ${rangeText} పట్టవచ్చు.${breakNote}`;
    },
  },
};

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  fifteen: 15, twenty: 20, twentyfive: 25, thirty: 30, forty: 40, fortyfive: 45, fifty: 50, sixty: 60,
  // Tamil
  ஒன்று: 1, இரண்டு: 2, மூன்று: 3, நான்கு: 4, ஐந்து: 5, பத்து: 10, முப்பது: 30,
  pathu: 10, irupathu: 20, muppathu: 30, naapathu: 40, ambathu: 50, aindhu: 5,
  // Hindi
  एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, दस: 10, बीस: 20, तीस: 30,
  das: 10, bees: 20, tees: 30, chalis: 40, pachas: 50, paanch: 5,
  // Telugu
  ఒకటి: 1, రెండు: 2, మూడు: 3, నాలుగు: 4, ఐదు: 5, పది: 10,
  padi: 10, iravai: 20, muppai: 30, nalabhai: 40, yaabhai: 50, aidu: 5,
};

function replaceWordNumbers(text: string): string {
  let out = text.toLowerCase();
  for (const [word, num] of Object.entries(WORD_NUMBERS)) {
    // Use boundary-safe replacement for Latin words, direct replacement for Indic words
    if (/^[a-z]+$/i.test(word)) {
      out = out.replace(new RegExp(`\\b${word}\\b`, 'gi'), String(num));
    } else {
      out = out.replaceAll(word, String(num));
    }
  }
  return out;
}

export function normalizeDurationMinutes(text: string): number | undefined {
  const norm = replaceWordNumbers(text);

  // Special spoken half/1.5 hour phrases across EN/TA/HI/TE
  if (/डेढ़\s*घंट|dedh\s*ghant|1\s*and\s*(?:a\s*)?half\s*hours?|ஒன்றரை\s*மணி|ఒకటిన్నర\s*గంట/i.test(norm)) {
    return 90;
  }
  if (/ढाई\s*घंट|dhai\s*ghant|2\s*and\s*(?:a\s*)?half\s*hours?|இரண்டரை\s*மணி/i.test(norm)) {
    return 150;
  }
  if (/\bhalf\s*(?:an\s*)?hour\b|arai\s*mani|அரை\s*மணி|आधा\s*घंटा|aadha\s*ghanta|ara\s*ganta|అర\s*గంట/i.test(norm)) {
    return 30;
  }

  // Hours (English, Tamil, Hindi, Telugu)
  const hourRegex = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|hr|mani\s*neram|மணி\s*நேரம்|மணி|घंट[ाे]?|gant(?:a|alu)|గంట(?:లు)?)/i;
  const hourMatch = norm.match(hourRegex);
  if (hourMatch) {
    return Math.round(parseFloat(hourMatch[1]) * 60);
  }

  // Minutes (English, Tamil, Hindi, Telugu)
  const minRegex = /(\d+)\s*(?:minutes?|mins?|min|nimisham|nimidam|நிமிட(?:ம்|ங்கள்)?|मिनट|निमिष|నిమిషా(?:లు|ల)?)/i;
  const minMatch = norm.match(minRegex);
  if (minMatch) {
    return parseInt(minMatch[1], 10);
  }

  return undefined;
}

export function isNoiseOrUnclear(text: string, confidence?: number): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return true;
  if (confidence !== undefined && confidence > 0 && confidence < 0.45) return true;
  const cleaned = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9\u0B80-\u0BFF\u0900-\u097F\u0C00-\u0C7F\s]/g, '')
    .trim();
  if (!cleaned) return true;
  const fillers = new Set(['uh', 'um', 'hmm', 'hm', 'err', 'ah', 'noise', 'static', 'unclear']);
  return fillers.has(cleaned);
}

export function isFragmentUtterance(text: string): boolean {
  const trimmed = text.trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  // Short dangling phrases ending in prepositions/articles/possessives
  if (
    words.length <= 6 &&
    /\b(for my|apply for my|for the|at the|in the|to the|my|the|for|at|and|with|about)\s*$/i.test(
      trimmed
    )
  ) {
    return true;
  }
  return false;
}

export function detectCodeSwitching(text: string): string[] {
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

export function matchLocation(text: string, locations: LocationRecord[]): LocationRecord | null {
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

export function matchDepartmentOrDisambiguate(
  text: string,
  loc?: LocationRecord
): { department?: string; ambiguousOptions?: string[] } {
  const lower = text.toLowerCase();

  // Explicit disambiguation check for RTO: "licence registration" / "license registration"
  const mentionsLicence = /\b(licen[cs]e|dl|renew|renewal|உரிமம்|புதுப்பித்தல்|लाइसेंस|नवीनीकरण|లైసెన్స్)\b/i.test(
    lower
  );
  const mentionsVehicleReg = /\b(vehicle|rc|registration|வாகன|पंजीकरण|రిజిస్ట్రేషన్)\b/i.test(
    lower
  );
  const mentionsRenewal = /\b(renew|renewal|புதுப்பித்தல்|नवीनीकरण|పునరుద్ధరణ)\b/i.test(lower);

  if (
    (!loc || loc.id === 'coimbatore-rto') &&
    mentionsLicence &&
    mentionsVehicleReg &&
    !mentionsRenewal &&
    !/\bvehicle\b/i.test(lower)
  ) {
    return { ambiguousOptions: ['License Renewal', 'Vehicle Registration'] };
  }

  const synonymMap: Array<[RegExp, string]> = [
    [/\b(?:licen[cs]e\s*renewal|renew(?:al)?|dl\s*renewal)\b|புதுப்பித்தல்|नवीनीकरण|పునరుద్ధరణ/i, 'License Renewal'],
    [/\b(?:vehicle\s*reg(?:istration)?|rc)\b|வாகன\s*பதிவு|वाहन\s*पंजीकरण|వాహన\s*రిజిస్ట్రేషన్/i, 'Vehicle Registration'],
    [/\b(?:driving\s*test|track\s*test|test)\b|ஓட்டுநர்\s*தேர்வு|ड्राइविंग\s*टेस्ट|డ్రైవింగ్\s*టెస్ట్/i, 'Driving Test'],
    [/\b(?:reg|registration|register)\b|பதிவு/i, 'Registration counter'],
    [/\b(opd|outpatient|doctor|general)\b/i, 'General OPD'],
    [/\b(?:pharm|medicine|tablet|marundhu|dawai|medical)\b|மருந்தகம்/i, 'Pharmacy'],
    [/\b(x-?ray|lab|scan|blood|diagnostic)\b/i, 'X-Ray & Lab'],
    [/\b(document|verification|passport)\b/i, 'Document Verification'],
    [/\b(biometric|photo|finger)\b/i, 'Biometrics Counter'],
    [/\b(cash|withdraw|deposit|teller)\b/i, 'Cash Counter'],
    [/\b(passbook|kyc|account)\b/i, 'Passbook & KYC'],
    [/\b(dine|dining|table|family|seat|eating)\b/i, 'Family Dining'],
    [/\b(parcel|takeaway|take away|pack)\b/i, 'Parcel Counter'],
    [/\b(licen[cs]e|dl)\b/i, 'License Renewal'],
  ];

  if (loc) {
    for (const dept of loc.departments) {
      const dLower = dept.toLowerCase();
      if (lower.includes(dLower)) return { department: dept };
    }
  }

  for (const [regex, mapped] of synonymMap) {
    if (regex.test(lower)) {
      if (loc) {
        const similar = loc.departments.find((d) =>
          d.toLowerCase().includes(mapped.split(' ')[0].toLowerCase())
        );
        if (similar) return { department: similar };
      }
      return { department: mapped };
    }
  }

  if (loc) {
    for (const dept of loc.departments) {
      const dTokens = dept.toLowerCase().split(/\s+/).filter((t) => t.length >= 3);
      if (dTokens.some((t) => lower.includes(t))) return { department: dept };
    }
  }

  return {};
}

export function extractMetrics(text: string): { queueSize?: number; waitMinutes?: number } {
  const normalized = replaceWordNumbers(text);
  let queueSize: number | undefined;
  let waitMinutes: number | undefined;

  const peopleRegex =
    /(?:around|about|approx(?:imately)?|nearly|lagbhag|sumar)?\s*(\d+)\s*(?:people|persons|ppl|members|patients|customers|peru|per|log|mandi|ஜனம்|பேர்|लोग|మంది)/i;
  const peopleMatch = normalized.match(peopleRegex);
  if (peopleMatch) {
    queueSize = parseInt(peopleMatch[1], 10);
  }

  waitMinutes = normalizeDurationMinutes(normalized);

  if (queueSize === undefined && waitMinutes === undefined) {
    const bareNums = normalized.match(/\b\d+\b/g);
    if (bareNums && bareNums.length === 2) {
      queueSize = parseInt(bareNums[0], 10);
      waitMinutes = parseInt(bareNums[1], 10);
    }
  }

  return { queueSize, waitMinutes };
}

export function parseStaffUpdateText(
  text: string,
  locations: LocationRecord[]
): {
  location?: LocationRecord;
  counterName: string;
  department?: string;
  currentToken: number | null;
  status: CounterStatus;
  statusNote: string | null;
} | null {
  const lower = text.toLowerCase();
  const counterMatch = lower.match(/(?:counter|கவுண்டர்|काउंटर|కౌంటర్)\s*#?\s*(\d+)/i);
  const tokenMatch = lower.match(/(?:token|டோக்கன்|टोकन|టోకెన్)\s*(?:no\.?|number|#)?\s*(\d+)/i);

  const isLunchOrBreak = /\b(lunch|break|tea\s*break|உணவு\s*இடைவேளை|लंच|भोजन)\b/i.test(lower);
  const isClosed = /\b(closed?|shut|stop(?:ped)?|மூட|बंद|మూసి)\b/i.test(lower);
  const isOpen = /\b(open|reopen|resumed|serving|now\s*serving|திற|खुल)\b/i.test(lower);

  if (!counterMatch && !tokenMatch && !isLunchOrBreak && !isClosed) {
    return null;
  }

  const matchedLoc = matchLocation(text, locations);
  const defaultRto = locations.find((l) => l.id === 'coimbatore-rto') ?? locations[0];
  const loc = matchedLoc ?? defaultRto;

  const deptRes = matchDepartmentOrDisambiguate(text, loc);
  const counterNum = counterMatch ? counterMatch[1] : null;
  const counterName = counterNum ? `Counter ${counterNum}` : 'Counter 1';

  // Map common counter numbers at RTO if department wasn't named
  let department = deptRes.department;
  if (!department && loc) {
    if (counterNum && loc.departments[parseInt(counterNum, 10) - 1]) {
      department = loc.departments[parseInt(counterNum, 10) - 1];
    } else {
      department = loc.departments[0];
    }
  }

  let status: CounterStatus = 'open';
  let statusNote: string | null = null;
  if (isLunchOrBreak) {
    status = 'break';
    statusNote = 'Closed for lunch / break';
  } else if (isClosed && !isOpen) {
    status = 'closed';
    statusNote = 'Counter closed';
  }

  return {
    location: loc,
    counterName,
    department,
    currentToken: tokenMatch ? parseInt(tokenMatch[1], 10) : null,
    status,
    statusNote,
  };
}

export function parseCitizenTokenText(
  text: string,
  locations: LocationRecord[]
): { myToken: number; location?: LocationRecord; department?: string } | null {
  const lower = text.toLowerCase();
  const tokenMatch = lower.match(
    /(?:i'm\s*token|i\s*am\s*token|my\s*token(?:\s*is|\s*no\.?|\s*number)?|token(?:\s*no\.?|\s*number)?|டோக்கன்|टोकन|టోకెన్)\s*#?\s*(\d+)/i
  );
  if (!tokenMatch) return null;

  const myToken = parseInt(tokenMatch[1], 10);
  const location = matchLocation(text, locations) ?? undefined;
  const deptRes = matchDepartmentOrDisambiguate(text, location);

  return {
    myToken,
    location,
    department: deptRes.department,
  };
}

export function matchChecklistQuery(text: string): RtoChecklistItem | null {
  const lower = text.toLowerCase();
  const asksDocs =
    /\b(?:need|document|documents|doc|checklist|required|bring|carry|steps|fee|fees)\b|ஆவண|தேவை|दस्तावेज़|चाहिए|పత్రాలు|కావాలి/i.test(
      lower
    );
  if (!asksDocs) return null;

  const checklists = loadChecklists();
  for (const item of checklists) {
    if (item.keywords.some((kw) => lower.includes(kw.toLowerCase()))) {
      return item;
    }
  }
  return null;
}

function isOutOfScope(text: string): boolean {
  return /\b(calendar|weather|cricket|score|movie|joke|news|recipe|prime\s*minister|stock|date\s+today|tamil\s+calendar)\b/i.test(
    text
  );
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
    relevant = summaries.filter(
      (s) => s.overallWaitMinutes !== null || s.nowServingToken !== null
    );
  }

  relevant.sort((a, b) => {
    const wa = a.overallWaitMinutes ?? a.estimated30Min ?? 999;
    const wb = b.overallWaitMinutes ?? b.estimated30Min ?? 999;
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
  const tokenPart =
    top.nowServingToken !== null ? `Now serving token ${top.nowServingToken}. ` : '';
  const waitStr =
    top.overallWaitMinutes !== null
      ? `${top.overallWaitMinutes} minutes`
      : top.estimated30Min !== null
        ? `~${top.estimated30Min} minutes`
        : 'no recent report';
  const est30 =
    top.estimated30Min !== null ? `~${top.estimated30Min} minutes` : 'unavailable';

  const altText =
    top.alternatives.length > 0
      ? ` Nearby faster alternative: ${top.alternatives[0].name} (${top.alternatives[0].reportedWaitMinutes ?? top.alternatives[0].estimated30Min} mins, ${top.alternatives[0].distanceKm} km away).`
      : '';

  const prefix = asksShortest && !matchedLoc
    ? `The shortest waiting time right now is at ${top.name}. `
    : '';

  if (language === 'ta') {
    return {
      replyText: `${top.name}: ${tokenPart}மதிப்பிடப்பட்ட காத்திருப்பு ${waitStr} (${top.confidenceLevel} நம்பகத்தன்மை). 30 நிமிடத்தில்: ${est30}.${altText}`,
      matchedLocations: relevant.slice(0, 4),
    };
  }
  if (language === 'hi') {
    return {
      replyText: `${top.name}: ${tokenPart}प्रतीक्षा समय ${waitStr} (${top.confidenceLevel} भरोसा)। 30 मिनट में अनुमान: ${est30}।${altText}`,
      matchedLocations: relevant.slice(0, 4),
    };
  }
  if (language === 'te') {
    return {
      replyText: `${top.name}: ${tokenPart}వేచి ఉండే సమయం ${waitStr} (${top.confidenceLevel} నమ్మకం). 30 నిమిషాల్లో: ${est30}.${altText}`,
      matchedLocations: relevant.slice(0, 4),
    };
  }

  return {
    replyText: `${prefix}${top.name}: ${tokenPart}Current wait is ${waitStr} (${top.confidenceLevel} confidence). Estimate in 30 mins: ${est30}.${altText}`,
    matchedLocations: relevant.slice(0, 4),
  };
}

export function interpretVoiceInput(req: VoiceInterpretRequest): VoiceInterpretResponse {
  const { text, language, step, draft, sessionId, speechConfidence, staffMode, userLat, userLng } =
    req;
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

  if (isFragmentUtterance(text)) {
    return {
      nextStep: step,
      replyText: t.fragment,
      draft,
      needsClarification: true,
      detectedIntent: 'unclear',
      detectedLanguages,
    };
  }

  if (isOutOfScope(text)) {
    return {
      nextStep: 'greeting',
      replyText: t.outOfScope,
      draft: {},
      detectedIntent: 'out_of_scope',
      detectedLanguages,
    };
  }

  const locations = getAllLocations();

  // 1. Confirmation step for crowd-report fallback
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
            : ` (Flagged as ${evalRes.status.replace('_', ' ')}: ${evalRes.flagReason})`;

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

  // 2. Staff Mode Voice Update (Task 1)
  if (staffMode) {
    const parsedStaff = parseStaffUpdateText(text, locations);
    if (!parsedStaff || !parsedStaff.location || !parsedStaff.department) {
      return {
        nextStep: 'greeting',
        replyText: t.staffUnclear,
        draft: {},
        needsClarification: true,
        detectedIntent: 'staff_update',
        detectedLanguages,
      };
    }

    const updated = upsertStaffCounterUpdate({
      locationId: parsedStaff.location.id,
      counterName: parsedStaff.counterName,
      department: parsedStaff.department,
      currentToken: parsedStaff.currentToken,
      status: parsedStaff.status,
      statusNote: parsedStaff.statusNote,
    });

    return {
      nextStep: 'greeting',
      replyText: t.staffUpdated(
        parsedStaff.location.name,
        updated.counterName,
        updated.department,
        updated.currentToken,
        updated.status,
        updated.statusNote
      ),
      draft: {},
      staffUpdate: updated,
      detectedIntent: 'staff_update',
      detectedLanguages,
    };
  }

  // 3. Voice Document Checklist (Task 3)
  const checklist = matchChecklistQuery(text);
  if (checklist) {
    const tr = checklist.translations[language] ?? checklist.translations.en;
    const replyText = `${tr.title}. Required documents: ${tr.documents.join('; ')}. ${tr.feesNote}`;
    return {
      nextStep: 'greeting',
      replyText,
      draft: {},
      checklist,
      detectedIntent: 'checklist',
      detectedLanguages,
    };
  }

  // 4. Citizen Token Check by Voice (Task 2)
  const citizenToken = parseCitizenTokenText(text, locations);
  if (citizenToken) {
    const targetLoc =
      citizenToken.location ??
      locations.find((l) => l.id === 'coimbatore-rto') ??
      locations[0];
    const est = computeCitizenTokenEstimate({
      locationId: targetLoc.id,
      department: citizenToken.department,
      myToken: citizenToken.myToken,
    });

    if (est) {
      const summaries = buildLocationSummaries(userLat, userLng);
      const matched = summaries.filter((s) => s.id === est.locationId);
      return {
        nextStep: 'greeting',
        replyText: t.citizenEstimateReply(
          est.locationName,
          est.department,
          est.myToken,
          est.currentToken,
          est.tokensAhead,
          est.rangeText,
          est.staffStatus
        ),
        draft: {},
        citizenEstimate: est,
        matchedLocations: matched,
        detectedIntent: 'citizen_token',
        detectedLanguages,
      };
    }
  }

  // 5. Disambiguation step if previous turn asked between options
  const matchedLoc = matchLocation(text, locations);
  const currentLoc =
    matchedLoc ??
    (draft.locationId ? locations.find((l) => l.id === draft.locationId) : undefined);

  const deptResult = matchDepartmentOrDisambiguate(text, currentLoc);
  const metrics = extractMetrics(text);

  if (deptResult.ambiguousOptions && !draft.department) {
    const nextDraft: VoiceDraftReport = {
      ...draft,
      locationId: currentLoc?.id ?? draft.locationId,
      locationName: currentLoc?.name ?? draft.locationName,
      ambiguousOptions: deptResult.ambiguousOptions,
      queueSize: metrics.queueSize ?? draft.queueSize,
      waitMinutes: metrics.waitMinutes ?? draft.waitMinutes,
      rawText: draft.rawText ? `${draft.rawText} | ${text}` : text,
    };
    return {
      nextStep: 'report_disambiguate',
      replyText: t.askDisambiguate(deptResult.ambiguousOptions),
      draft: nextDraft,
      needsDisambiguation: true,
      disambiguationOptions: deptResult.ambiguousOptions,
      detectedIntent: 'report',
      detectedLanguages,
    };
  }

  // Merge extracted entities into draft (one-shot or multi-turn, never overwriting filled fields!)
  const nextDraft: VoiceDraftReport = {
    ...draft,
    locationId: currentLoc?.id ?? draft.locationId,
    locationName: currentLoc?.name ?? draft.locationName,
    department: deptResult.department ?? draft.department,
    ambiguousOptions: undefined,
    queueSize: metrics.queueSize ?? draft.queueSize,
    waitMinutes: metrics.waitMinutes ?? draft.waitMinutes,
    rawText: draft.rawText ? `${draft.rawText} | ${text}` : text,
  };

  const wantsReport =
    /\b(report|submit|add|update|log|waiting at|i am at|i'm at|பதிவு|அறிக்கை|रिपोर्ट|बता|నివేదించు)\b/i.test(
      text
    ) ||
    metrics.queueSize !== undefined ||
    metrics.waitMinutes !== undefined;

  const wantsCheck =
    /\b(check|shortest|crowded|crowd|how long|which|wait(?:ing)?\s*time|near(?:by)?|status|எவ்வளவு|கூட்டம்|कितना|भीड़|ఎంత|రద్దీ)\b/i.test(
      text
    );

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

  if (step === 'greeting' && wantsReport && !nextDraft.locationId) {
    return {
      nextStep: 'report_place',
      replyText: t.askPlace,
      draft: nextDraft,
      detectedIntent: 'report',
      detectedLanguages,
    };
  }

  // If user in greeting said something unrecognized with no entities
  if (
    step === 'greeting' &&
    !nextDraft.locationId &&
    !nextDraft.department &&
    nextDraft.queueSize === undefined &&
    nextDraft.waitMinutes === undefined
  ) {
    return {
      nextStep: 'greeting',
      replyText: t.outOfScope,
      draft: {},
      detectedIntent: 'out_of_scope',
      detectedLanguages,
    };
  }

  // Ask only for missing fields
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
