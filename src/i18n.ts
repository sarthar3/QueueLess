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
    tapToSpeak: string;
    listening: string;
    micUnavailable: string;
    typePlaceholder: string;
    send: string;
    reportQueueBtn: string;
    checkWaitBtn: string;
    communityReported: string;
    aiPredicted: string;
    demoBanner: string;
    nearbyPlaces: string;
    recentReports: string;
  }
> = {
  en: {
    tagline: "Don't wait in line. Know the line.",
    greeting:
      'Welcome to QueueLess! Would you like to report a queue or check waiting times nearby?',
    tapToSpeak: 'Tap to Speak',
    listening: 'Listening... speak naturally',
    micUnavailable:
      'Microphone unavailable or blocked. Use text entry or sample voice prompts below.',
    typePlaceholder: 'Type or edit your response (English, Tanglish, Hinglish, Telugu)...',
    send: 'Send',
    reportQueueBtn: 'Report a Queue',
    checkWaitBtn: 'Check Shortest Hospital',
    communityReported: 'Community Reported',
    aiPredicted: 'AI Predicted',
    demoBanner:
      'Includes clearly labelled Demonstration Data for Coimbatore alongside live community reports stored in SQLite.',
    nearbyPlaces: 'Nearby Places & Live Queues',
    recentReports: 'Community Reliability Feed',
  },
  ta: {
    tagline: 'வரிசையில் காத்திருக்காதீர்கள். நிலவரத்தை முன்கூட்டியே அறியுங்கள்.',
    greeting:
      'QueueLess-க்கு வரவேற்கிறோம்! நீங்கள் வரிசை நிலவரத்தை பதிவு செய்ய விரும்புகிறீர்களா அல்லது அருகிலுள்ள காத்திருப்பு நேரத்தை அறிய விரும்புகிறீர்களா?',
    tapToSpeak: 'பேச தட்டவும்',
    listening: 'கேட்கிறது... இயல்பாகப் பேசுங்கள்',
    micUnavailable:
      'மைக்ரோஃபோன் கிடைக்கவில்லை. கீழே உள்ள உரைப் பெட்டியைப் பயன்படுத்தவும்.',
    typePlaceholder: 'உங்கள் பதிலை தட்டச்சு செய்யவும் அல்லது திருத்தவும்...',
    send: 'அனுப்பு',
    reportQueueBtn: 'வரிசையைப் பதிவு செய்',
    checkWaitBtn: 'குறைந்த நேர மருத்துவமனை',
    communityReported: 'சமூக அறிக்கை',
    aiPredicted: 'AI கணிப்பு',
    demoBanner:
      'கோயம்புத்தூருக்கான மாதிரி தரவுகளும் (Demo Data) நேரடி சமூக அறிக்கைகளும் இதில் உள்ளன.',
    nearbyPlaces: 'அருகிலுள்ள இடங்கள்',
    recentReports: 'சமூக நம்பகத்தன்மை பட்டியல்',
  },
  hi: {
    tagline: 'लाइन में इंतज़ार न करें। लाइन को पहले से जानें।',
    greeting:
      'QueueLess में आपका स्वागत है! क्या आप कतार की स्थिति रिपोर्ट करना चाहते हैं या आस-पास का प्रतीक्षा समय जानना चाहते हैं?',
    tapToSpeak: 'बोलने के लिए टैप करें',
    listening: 'सुन रहा हूँ... स्वाभाविक रूप से बोलें',
    micUnavailable:
      'माइक्रोफ़ोन उपलब्ध नहीं है। नीचे टेक्स्ट बॉक्स का उपयोग करें।',
    typePlaceholder: 'अपना संदेश लिखें या सुधारें...',
    send: 'भेजें',
    reportQueueBtn: 'कतार रिपोर्ट करें',
    checkWaitBtn: 'सबसे कम समय वाला अस्पताल',
    communityReported: 'समुदाय द्वारा रिपोर्ट',
    aiPredicted: 'AI अनुमान',
    demoBanner:
      'इसमें कोयंबटूर के लिए स्पष्ट रूप से चिह्नित डेमो डेटा और लाइव सामुदायिक रिपोर्ट शामिल हैं।',
    nearbyPlaces: 'आस-पास के स्थान',
    recentReports: 'सामुदायिक विश्वसनीयता फ़ीड',
  },
  te: {
    tagline: 'లైన్‌లో వేచి ఉండకండి. లైన్ పరిస్థితిని ముందే తెలుసుకోండి.',
    greeting:
      'QueueLess కు స్వాగతం! మీరు క్యూ సమాచారాన్ని నివేదించాలనుకుంటున్నారా లేదా దగ్గరలోని వేచి ఉండే సమయాన్ని తెలుసుకోవాలనుకుంటున్నారా?',
    tapToSpeak: 'మాట్లాడటానికి నొక్కండి',
    listening: 'వింటోంది... సహజంగా మాట్లాడండి',
    micUnavailable:
      'మైక్రోఫోన్ అందుబాటులో లేదు. దిగువ టెక్స్ట్ బాక్స్ ఉపయోగించండి.',
    typePlaceholder: 'మీ సమాధానాన్ని టైప్ చేయండి లేదా సవరించండి...',
    send: 'పంపు',
    reportQueueBtn: 'క్యూ నివేదించు',
    checkWaitBtn: 'తక్కువ సమయం ఉన్న ఆసుపత్రి',
    communityReported: 'కమ్యూనిటీ నివేదిక',
    aiPredicted: 'AI అంచనా',
    demoBanner:
      'ఇందులో కోయంబత్తూర్ కోసం డెమో డేటా మరియు లైవ్ కమ్యూనిటీ నివేదికలు ఉన్నాయి.',
    nearbyPlaces: 'దగ్గరలోని ప్రదేశాలు',
    recentReports: 'కమ్యూనిటీ విశ్వసనీయత ఫీడ్',
  },
};

export const SAMPLE_PROMPTS = [
  {
    label: 'Step-by-step Report',
    text: "I'm at Coimbatore Government Hospital",
  },
  {
    label: 'Tanglish One-Shot',
    text: 'Coimbatore GH registration-la 30 peru irukanga, 40 mins aagum',
  },
  {
    label: 'Hinglish Report',
    text: 'Passport Seva mein 18 log hain, 25 minute wait hai',
  },
  {
    label: 'Shortest Hospital?',
    text: 'Which hospital nearby has the shortest waiting time?',
  },
  {
    label: 'Is RTO Crowded?',
    text: 'Is the RTO crowded right now?',
  },
  {
    label: 'Test Noisy Speech',
    text: 'uh',
  },
];
