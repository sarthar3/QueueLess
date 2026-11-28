import type { LanguageCode } from '../shared/types';

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  speechLocale: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', speechLocale: 'en-IN' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', speechLocale: 'ta-IN' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', speechLocale: 'hi-IN' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', speechLocale: 'te-IN' },
];

export const UI_TEXT: Record<
  LanguageCode,
  {
    tagline: string;
    greeting: string;
    staffGreeting: string;
    tapToSpeak: string;
    listening: string;
    processing: string;
    micErrorLabel: string;
    micUnavailable: string;
    typePlaceholder: string;
    send: string;
    checkTokenBtn: string;
    rtoDocsBtn: string;
    reportQueueBtn: string;
    staffMode: string;
    citizenMode: string;
    enterPin: string;
    unlock: string;
    invalidPin: string;
    staffLock: string;
    staffHint: string;
    nowServing: string;
    updatedJustNow: string;
    verifiedByStaff: string;
    communityReport: string;
    demoData: string;
    estimateLabel: string;
    howCalculated: string;
    notifyMe: string;
    notifyActive: string;
    notifyAlertTitle: string;
    notifyAlertSpoken: (token: number, place: string, range: string) => string;
    runDemoScenario: string;
    resetDemo: string;
    nearbyPlaces: string;
    recentReports: string;
    searchPlaceholder: string;
    allPlaces: string;
    hospitals: string;
    govtOffices: string;
    banks: string;
    restaurants: string;
    confirmDetails: string;
    confirmSubmit: string;
    editNumbers: string;
    cancel: string;
    serverError: string;
    requiredDocs: string;
    typicalSteps: string;
    feesDisclaimer: string;
    manualReportTitle: string;
    submitUpdate: string;
  }
> = {
  en: {
    tagline: "Don't wait in line. Know the line.",
    greeting:
      'Welcome to QueueLess! Tell me your token number, ask for RTO documents, or report a queue.',
    staffGreeting:
      'Staff Mode active. Speak a counter update, e.g. "Counter 3 serving token 45" or "Counter 2 closed for lunch".',
    tapToSpeak: 'Tap to Speak',
    listening: 'Listening... speak now',
    processing: 'Processing...',
    micErrorLabel: 'Mic issue',
    micUnavailable:
      'Microphone unavailable or blocked (supported on localhost & HTTPS). Use typed input or sample prompts below.',
    typePlaceholder: 'Fallback: type or edit here (English, Tanglish, Hinglish, Telugu)...',
    send: 'Send',
    checkTokenBtn: 'Check My Token',
    rtoDocsBtn: 'RTO Documents',
    reportQueueBtn: 'Report Queue',
    staffMode: 'Staff Mode',
    citizenMode: 'Citizen Mode',
    enterPin: 'Enter Staff PIN (demo: 1234)',
    unlock: 'Unlock',
    invalidPin: 'Invalid PIN. Try 1234 for demo.',
    staffLock: 'Exit Staff Mode',
    staffHint: 'Say: "Counter 3 serving token 46" or "Counter 2 closed for lunch"',
    nowServing: 'Now serving: Token',
    updatedJustNow: 'Updated just now',
    verifiedByStaff: 'Verified by staff',
    communityReport: 'Community report',
    demoData: 'DEMO DATA',
    estimateLabel: 'Estimated Wait',
    howCalculated: 'How is this calculated?',
    notifyMe: 'Notify me (≤10m or ≤5 tokens)',
    notifyActive: 'Alert armed — watching live updates',
    notifyAlertTitle: 'Your turn is approaching!',
    notifyAlertSpoken: (token, place, range) =>
      `Attention! Your token ${token} at ${place} is coming up soon. Estimated wait is ${range}.`,
    runDemoScenario: 'Run Live Demo Scenario',
    resetDemo: 'Reset Demo',
    nearbyPlaces: 'Places & Live Queues',
    recentReports: 'Community Trust Feed',
    searchPlaceholder: 'Search hospital, RTO, bank, restaurant...',
    allPlaces: 'All Places',
    hospitals: 'Hospitals',
    govtOffices: 'Govt Offices',
    banks: 'Banks',
    restaurants: 'Restaurants',
    confirmDetails: 'Confirm Extracted Details',
    confirmSubmit: 'Confirm & Submit',
    editNumbers: 'Edit Numbers',
    cancel: 'Cancel',
    serverError: 'Could not reach the QueueLess server. Please try again.',
    requiredDocs: 'Required Documents',
    typicalSteps: 'Steps',
    feesDisclaimer: 'Fees are approximate — verify on the official portal.',
    manualReportTitle: 'Manual Community Report (Fallback)',
    submitUpdate: 'Submit & Update Estimate',
  },
  ta: {
    tagline: 'வரிசையில் காத்திருக்காதீர்கள். நிலவரத்தை முன்கூட்டியே அறியுங்கள்.',
    greeting:
      'QueueLess-க்கு வரவேற்கிறோம்! உங்கள் டோக்கன் எண், RTO ஆவணங்கள் அல்லது வரிசை நேரத்தைக் கேளுங்கள்.',
    staffGreeting:
      'பணியாளர் பயன்முறை: "Counter 3 serving token 45" அல்லது "Counter 2 closed for lunch" எனப் பேசுங்கள்.',
    tapToSpeak: 'பேச தட்டவும்',
    listening: 'கேட்கிறது... இப்போது பேசுங்கள்',
    processing: 'செயலாக்குகிறது...',
    micErrorLabel: 'மைக் சிக்கல்',
    micUnavailable:
      'மைக்ரோஃபோன் கிடைக்கவில்லை (localhost & HTTPS-ல் வேலை செய்யும்). கீழே தட்டச்சு செய்யவும்.',
    typePlaceholder: 'உங்கள் பதிலை தட்டச்சு செய்யவும் அல்லது திருத்தவும்...',
    send: 'அனுப்பு',
    checkTokenBtn: 'டோக்கன் நிலை',
    rtoDocsBtn: 'RTO ஆவணங்கள்',
    reportQueueBtn: 'வரிசை பதிவு',
    staffMode: 'பணியாளர் பயன்முறை',
    citizenMode: 'குடிமக்கள் பயன்முறை',
    enterPin: 'PIN உள்ளிடவும் (டெமோ: 1234)',
    unlock: 'திற',
    invalidPin: 'தவறான PIN. டெமோவிற்கு 1234.',
    staffLock: 'பணியாளர் பயன்முறையிலிருந்து வெளியேறு',
    staffHint: 'சொல்லுங்கள்: "Counter 3 serving token 46"',
    nowServing: 'தற்போது டோக்கன்',
    updatedJustNow: 'இப்போது புதுப்பிக்கப்பட்டது',
    verifiedByStaff: 'பணியாளர் சரிபார்த்தது',
    communityReport: 'சமூக அறிக்கை',
    demoData: 'மாதிரி தரவு',
    estimateLabel: 'மதிப்பிடப்பட்ட நேரம்',
    howCalculated: 'இது எப்படி கணக்கிடப்படுகிறது?',
    notifyMe: 'எனக்கு அறிவி (≤10 நிமி அல்லது ≤5 டோக்கன்)',
    notifyActive: 'அறிவிப்பு இயக்கப்பட்டது',
    notifyAlertTitle: 'உங்கள் முறை நெருங்கிவிட்டது!',
    notifyAlertSpoken: (token, place, range) =>
      `கவனம்! ${place}-ல் உங்கள் டோக்கன் ${token} விரைவில் அழைக்கப்படும். நேரம் சுமார் ${range}.`,
    runDemoScenario: 'நேரடி டெமோ இயக்கு',
    resetDemo: 'டெமோ மீட்டமை',
    nearbyPlaces: 'இடங்கள் மற்றும் நேரடி வரிசை',
    recentReports: 'சமூக நம்பகத்தன்மை பட்டியல்',
    searchPlaceholder: 'மருத்துவமனை, RTO, வங்கி தேடுங்கள்...',
    allPlaces: 'அனைத்தும்',
    hospitals: 'மருத்துவமனைகள்',
    govtOffices: 'அரசு அலுவலகங்கள்',
    banks: 'வங்கிகள்',
    restaurants: 'உணவகங்கள்',
    confirmDetails: 'விவரங்களை உறுதிப்படுத்தவும்',
    confirmSubmit: 'உறுதி செய்து சமர்ப்பி',
    editNumbers: 'எண்களைத் திருத்து',
    cancel: 'ரத்து',
    serverError: 'சேவையகத்தைத் தொடர்பு கொள்ள முடியவில்லை. மீண்டும் முயலவும்.',
    requiredDocs: 'தேவையான ஆவணங்கள்',
    typicalSteps: 'படிகள்',
    feesDisclaimer: 'கட்டணங்கள் தோராயமானவை — அதிகாரப்பூர்வ தளத்தில் சரிபார்க்கவும்.',
    manualReportTitle: 'கைமுறை சமூக அறிக்கை',
    submitUpdate: 'சமர்ப்பி & புதுப்பி',
  },
  hi: {
    tagline: 'लाइन में इंतज़ार न करें। लाइन को पहले से जानें।',
    greeting:
      'QueueLess में आपका स्वागत है! अपना टोकन नंबर बताएं, RTO दस्तावेज़ पूछें, या कतार की स्थिति जांचें।',
    staffGreeting:
      'स्टाफ मोड सक्रिय। बोलें: "Counter 3 serving token 45" या "Counter 2 closed for lunch"।',
    tapToSpeak: 'बोलने के लिए टैप करें',
    listening: 'सुन रहा हूँ... अभी बोलें',
    processing: 'प्रोसेस हो रहा है...',
    micErrorLabel: 'माइक समस्या',
    micUnavailable:
      'माइक्रोफ़ोन उपलब्ध नहीं है (localhost व HTTPS पर काम करता है)। नीचे टाइप करें।',
    typePlaceholder: 'यहाँ लिखें या सुधारें...',
    send: 'भेजें',
    checkTokenBtn: 'मेरा टोकन जांचें',
    rtoDocsBtn: 'RTO दस्तावेज़',
    reportQueueBtn: 'कतार रिपोर्ट करें',
    staffMode: 'स्टाफ मोड',
    citizenMode: 'नागरिक मोड',
    enterPin: 'स्टाफ PIN दर्ज करें (डेमो: 1234)',
    unlock: 'खोलें',
    invalidPin: 'गलत PIN। डेमो के लिए 1234 डालें।',
    staffLock: 'स्टाफ मोड बंद करें',
    staffHint: 'बोलें: "Counter 3 serving token 46"',
    nowServing: 'वर्तमान टोकन',
    updatedJustNow: 'अभी अपडेट हुआ',
    verifiedByStaff: 'स्टाफ द्वारा सत्यापित',
    communityReport: 'सामुदायिक रिपोर्ट',
    demoData: 'डेमो डेटा',
    estimateLabel: 'अनुमानित समय',
    howCalculated: 'यह कैसे गिना जाता है?',
    notifyMe: 'मुझे सूचित करें (≤10 मिनट या ≤5 टोकन)',
    notifyActive: 'अलर्ट चालू है — लाइव अपडेट देख रहा है',
    notifyAlertTitle: 'आपकी बारी आने वाली है!',
    notifyAlertSpoken: (token, place, range) =>
      `ध्यान दें! ${place} में आपका टोकन ${token} जल्द आने वाला है। अनुमानित समय ${range} है।`,
    runDemoScenario: 'लाइव डेमो चलाएं',
    resetDemo: 'डेमो रीसेट',
    nearbyPlaces: 'स्थान और लाइव कतार',
    recentReports: 'सामुदायिक विश्वसनीयता फ़ीड',
    searchPlaceholder: 'अस्पताल, RTO, बैंक, रेस्तरां खोजें...',
    allPlaces: 'सभी स्थान',
    hospitals: 'अस्पताल',
    govtOffices: 'सरकारी कार्यालय',
    banks: 'बैंक',
    restaurants: 'रेस्तरां',
    confirmDetails: 'विवरण की पुष्टि करें',
    confirmSubmit: 'पुष्टि करें और सबमिट करें',
    editNumbers: 'संख्या सुधारें',
    cancel: 'रद्द करें',
    serverError: 'QueueLess सर्वर से संपर्क नहीं हो सका। पुनः प्रयास करें।',
    requiredDocs: 'आवश्यक दस्तावेज़',
    typicalSteps: 'प्रक्रिया के चरण',
    feesDisclaimer: 'शुल्क अनुमानित हैं — आधिकारिक पोर्टल पर जांचें।',
    manualReportTitle: 'मैन्युअल सामुदायिक रिपोर्ट',
    submitUpdate: 'सबमिट करें और अपडेट करें',
  },
  te: {
    tagline: 'లైన్‌లో వేచి ఉండకండి. లైన్ పరిస్థితిని ముందే తెలుసుకోండి.',
    greeting:
      'QueueLess కు స్వాగతం! మీ టోకెన్ నంబర్ చెప్పండి, RTO పత్రాలు అడగండి, లేదా క్యూ సమయాన్ని తనిఖీ చేయండి.',
    staffGreeting:
      'స్టాఫ్ మోడ్ ఆన్‌లో ఉంది. "Counter 3 serving token 45" అని చెప్పండి.',
    tapToSpeak: 'మాట్లాడటానికి నొక్కండి',
    listening: 'వింటోంది... ఇప్పుడు మాట్లాడండి',
    processing: 'ప్రాసెస్ అవుతోంది...',
    micErrorLabel: 'మైక్ సమస్య',
    micUnavailable:
      'మైక్రోఫోన్ అందుబాటులో లేదు (localhost & HTTPS లో పనిచేస్తుంది). దిగువ టైప్ చేయండి.',
    typePlaceholder: 'ఇక్కడ టైప్ చేయండి లేదా సవరించండి...',
    send: 'పంపు',
    checkTokenBtn: 'నా టోకెన్',
    rtoDocsBtn: 'RTO పత్రాలు',
    reportQueueBtn: 'క్యూ నివేదించు',
    staffMode: 'స్టాఫ్ మోడ్',
    citizenMode: 'పౌర మోడ్',
    enterPin: 'స్టాఫ్ PIN నమోదు చేయండి (డెమో: 1234)',
    unlock: 'అన్‌లాక్',
    invalidPin: 'తప్పు PIN. డెమో కోసం 1234 ప్రయత్నించండి.',
    staffLock: 'స్టాఫ్ మోడ్ ముగించు',
    staffHint: 'చెప్పండి: "Counter 3 serving token 46"',
    nowServing: 'ఇప్పుడు టోకెన్',
    updatedJustNow: 'ఇప్పుడే నవీకరించబడింది',
    verifiedByStaff: 'సిబ్బంది ధృవీకరించారు',
    communityReport: 'కమ్యూనిటీ నివేదిక',
    demoData: 'డెమో డేటా',
    estimateLabel: 'అంచనా సమయం',
    howCalculated: 'ఇది ఎలా లెక్కించబడుతుంది?',
    notifyMe: 'నాకు తెలియజేయండి (≤10 నిమి లేదా ≤5 టోకెన్లు)',
    notifyActive: 'అలర్ట్ ఆన్‌లో ఉంది',
    notifyAlertTitle: 'మీ వంతు దగ్గరలో ఉంది!',
    notifyAlertSpoken: (token, place, range) =>
      `గమనిక! ${place} లో మీ టోకెన్ ${token} త్వరలో రాబోతోంది. అంచనా సమయం ${range}.`,
    runDemoScenario: 'లైవ్ డెమో నడపండి',
    resetDemo: 'డెమో రీసెట్',
    nearbyPlaces: 'ప్రదేశాలు & లైవ్ క్యూలు',
    recentReports: 'కమ్యూనిటీ విశ్వసనీయత ఫీడ్',
    searchPlaceholder: 'ఆసుపత్రి, RTO, బ్యాంక్ వెతకండి...',
    allPlaces: 'అన్నీ',
    hospitals: 'ఆసుపత్రులు',
    govtOffices: 'ప్రభుత్వ కార్యాలయాలు',
    banks: 'బ్యాంకులు',
    restaurants: 'రెస్టారెంట్లు',
    confirmDetails: 'వివరాలను నిర్ధారించండి',
    confirmSubmit: 'నిర్ధారించి సమర్పించండి',
    editNumbers: 'సంఖ్యలను సవరించండి',
    cancel: 'రద్దు',
    serverError: 'సర్వర్‌ను చేరుకోలేకపోయాము. దయచేసి మళ్లీ ప్రయత్నించండి.',
    requiredDocs: 'అవసరమైన పత్రాలు',
    typicalSteps: 'దశలు',
    feesDisclaimer: 'ఫీజులు సుమారుగా ఉంటాయి — అధికారిక పోర్టల్‌లో తనిఖీ చేయండి.',
    manualReportTitle: 'మాన్యువల్ కమ్యూనిటీ నివేదిక',
    submitUpdate: 'సమర్పించు & అప్‌డేట్ చేయి',
  },
};

export const SAMPLE_PROMPTS = [
  {
    label: 'Citizen Token',
    text: "I'm token 47 at Coimbatore RTO, licence renewal",
  },
  {
    label: 'RTO Checklist',
    text: 'What do I need for licence renewal?',
  },
  {
    label: 'One-Shot Report',
    text: '85 people waiting at Coimbatore RTO for licence renewal, 5 hours',
  },
  {
    label: 'Tanglish Report',
    text: 'Coimbatore GH registration-la 30 peru irukanga, 40 mins aagum',
  },
  {
    label: 'Shortest Hospital',
    text: 'Which hospital nearby has the shortest waiting time?',
  },
  {
    label: 'Staff Update',
    text: 'Counter 3 serving token 46 at Coimbatore RTO',
  },
];
