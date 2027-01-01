// What a customer said to the voice button, in English, Telugu or Hindi. All of it is worked out on the phone: no AI service, no cost.
export type Wish = 'book' | 'show' | 'cancel' | 'move' | 'code' | 'pay' | 'bookings' | 'history' | 'account' | 'addresses' | 'help' | 'home' | 'services' | 'message' | 'rate' | 'language' | 'signout' | 'basket' | 'checkout' | 'status' | 'notices' | 'call' | 'back' | 'place' | 'password' | 'details';
export interface Said { wish: Wish; /** The words that may name a service. */ words: string[]; day: string; time: string; quantity: number | null }

const has = (s: string, list: string) => list.split('|').some((w) => (/^[a-z ]+$/.test(w) ? new RegExp(`\\b${w}\\b`).test(s) : w.includes(' ') ? s.includes(w) : s.split(/\s+/).some((x) => (w.length < 3 ? x === w : x.startsWith(w))))); // "పే" is pay, and not the start of "పేజీ"
const DAYS = ['sunday|ఆదివారం|रविवार|इतवार', 'monday|సోమవారం|सोमवार', 'tuesday|మంగళవారం|मंगलवार', 'wednesday|బుధవారం|बुधवार', 'thursday|గురువారం|गुरुवार|बृहस्पतिवार', 'friday|శుక్రవారం|शुक्रवार', 'saturday|శనివారం|शनिवार'];
const MONTHS = ['january|jan|జనవరి|जनवरी', 'february|feb|ఫిబ్రవరి|फरवरी|फ़रवरी', 'march|మార్చి|मार्च', 'april|ఏప్రిల్|अप्रैल', 'may|మే|मई', 'june|జూన్|जून', 'july|జూలై|जुलाई', 'august|ఆగస్టు|ఆగస్ట్|अगस्त', 'september|సెప్టెంబర్|सितंबर|सितम्बर', 'october|అక్టోబర్|अक्टूबर', 'november|నవంబర్|नवंबर|नवम्बर', 'december|డిసెంబర్|दिसंबर|दिसम्बर'];
const NUMBERS = ['one|ఒకటి|एक', 'two|రెండు|दो', 'three|మూడు|तीन', 'four|నాలుగు|चार', 'five|ఐదు|पांच|पाँच', 'six|ఆరు|छह|छः', 'seven|ఏడు|सात', 'eight|ఎనిమిది|आठ', 'nine|తొమ్మిది|नौ', 'ten|పది|दस', 'eleven|పదకొండు|ग्यारह', 'twelve|పన్నెండు|बारह'];
const TODAY = 'today|tonight|now|ఈరోజు|ఈ రోజు|ఇవాళ|ఇప్పుడు|आज|अभी', TOMORROW = 'tomorrow|రేపు|రేపటికి|कल', AFTER = 'day after tomorrow|ఎల్లుండి|परसों';
const MORNING = 'morning|am|a m|ఉదయం|పొద్దున|सुबह', NOON = 'afternoon|మధ్యాహ్నం|दोपहर', EVENING = 'evening|tonight|night|pm|p m|సాయంత్రం|రాత్రి|शाम|रात';
const WISH: [Wish, string][] = [
  ['help', 'problem|complaint|complain|refund|సమస్య|ఫిర్యాదు|समस्या|शिकायत'],
  ['message', 'message|tell him|tell her|tell them|మెసేజ్|मैसेज|संदेश'], ['signout', 'sign out|log out|logout|లాగౌట్|లాగ్ అవుట్|लॉग आउट|लॉगआउट'], ['language', 'language|భాష|भाषा'], ['rate', 'rate my|rate the|rating|star|stars|review|రేటింగ్|స్టార్|रेटिंग|स्टार'],
  ['checkout', 'place order|place the order|place my order|checkout|check out'], ['basket', 'basket|cart|బాస్కెట్|కార్ట్|टोकरी|बास्केट|कार्ट'], ['password', 'password|పాస్‌వర్డ్|पासवर्ड'], ['call', 'call him|call her|call them|call the|call my|కాల్ చేయి|కాల్ చెయ్|कॉल करो|कॉल कर'],
  ['notices', 'notification|notifications|నోటిఫికేషన్|नोटिफिकेशन|सूचना'], ['back', 'go back|వెనక్కి|वापस'], ['place', 'my location|change location|change the location|change place|లొకేషన్|लोकेशन'], ['details', 'my details|my name|my email|నా వివరాలు|मेरी जानकारी'],
  ['cancel', 'cancel|క్యాన్సిల్|క్యాన్సల్|రద్దు|कैंसिल|कैंसल|रद्द'], ['move', 'reschedule|postpone|change the time|change time|change my booking|టైం మార్చు|సమయం మార్చు|రీషెడ్యూల్|समय बदल|टाइम बदल|रीशेड्यूल'],
  ['code', 'code|otp|o t p|pin|కోడ్|ఓటీపీ|ఓటిపి|कोड|ओटीपी'], ['pay', 'pay|payment|పే|పేమెంట్|చెల్లించ|पेमेंट|भुगतान|पे'],
  ['status', 'where is|status|who is coming|when will|ఎక్కడ ఉంది|ఎక్కడ ఉన్నా|ఎప్పుడు వస్తా|कहाँ है|कहां है|कब आएगा|कब आएंगे|स्टेटस|స్టేటస్'], ['bookings', 'my bookings|my booking|my orders|my order|show bookings|నా బుకింగ్|నా ఆర్డర్|मेरी बुकिंग|मेरे ऑर्डर|मेरा ऑर्डर'], ['history', 'history|హిస్టరీ|हिस्ट्री|इतिहास'],
  ['addresses', 'my address|my addresses|నా అడ్రస్|నా చిరునామా|मेरा पता|मेरे पते'], ['account', 'account|profile|అకౌంట్|ప్రొఫైల్|अकाउंट|खाता|प्रोफाइल'], ['help', 'help|problem|complaint|support|సహాయం|సమస్య|ఫిర్యాదు|मदद|समस्या|शिकायत'],
];
const BOOK = 'add|book|order|buy|need|want|send|get me|బుక్|ఆర్డర్|కావాలి|పంపండి|పంపు|బుక్ చేయి|बुक|ऑर्डर|चाहिए|भेजो|मंगाओ|मंगवा';
/** Words that never name a service. */
const FILL = new Set(`add not a an the i me my we us you your please can could would will for to at on in of and or is it this that by with from some now hey hi hello shaan shan need want book booking order buy send get give make do show see open find search tell what how much price cost rate service services today tonight tomorrow day after morning afternoon evening night am pm oclock clock next around kg kgs kilo kilos gram grams litre litres liter liters packet packets half
తెరువు తెరవండి ఓపెన్ వెతుకు వెతకండి నాకు నా ఒక ఒకటి కావాలి కావాలా చేయి చేయండి చెయ్యి చెయ్యండి చేసి పెట్టు పెట్టండి బుక్ బుకింగ్ ఆర్డర్ పంపు పంపండి చూపించు చూపించండి ఎంత ధర రేటు సర్వీస్ కోసం కి కు గంటలకు గంటలకి గంటల దయచేసి ఈరోజు ఈ రోజు ఇవాళ ఇప్పుడు రేపు రేపటికి ఎల్లుండి ఉదయం పొద్దున మధ్యాహ్నం సాయంత్రం రాత్రి కిలో కిలోల కేజీ లీటర్ లీటర్ల గ్రాములు
खोलो खोलिए ओपन ढूंढो मुझे मेरा मेरी मेरे एक को के का की में पर है हैं हो से और चाहिए करो कर करें कीजिए दो दीजिए बुक बुकिंग ऑर्डर भेजो भेजें मंगाओ मंगवाओ दिखाओ दिखाइए कितना कितने दाम कीमत रेट सर्विस लिए बजे कृपया आज अभी कल परसों सुबह दोपहर शाम रात किलो लीटर ग्राम`.split(/\s+/));

const only = <K,>(l: K[]) => (l.length === 1 ? l[0] : undefined); // "repair" is in several
/** The kind of work or food that all the words name: "restaurants", "plumber". */
export const kindOf = <K extends { name: string }>(words: string[], kinds: K[]) => (words.length ? only(kinds.filter((k) => { const own = k.name.toLowerCase().split(/[^a-z]+/); return words.every((w) => own.some((o) => o === w || (w.length > 4 && o.startsWith(w.replace(/(ings?|ers?|es|s)$/, ''))))); })) : undefined);
/** English names of work and food, as they are said and written in Telugu and Hindi. */
const SAME: Record<string, string> = Object.fromEntries(Object.entries({
  plumber: 'ప్లంబర్ ప్లంబింగ్ प्लंबर प्लम्बर', electrician: 'ఎలక్ట్రీషియన్ కరెంట్ इलेक्ट्रीशियन बिजली', carpenter: 'కార్పెంటర్ వడ్రంగి कारपेंटर बढ़ई', painter: 'పెయింటర్ పెయింటింగ్ पेंटर पेंटिंग', driver: 'డ్రైవర్ ड्राइवर', cook: 'వంట కుక్ कुक रसोइया',
  sofa: 'సోఫా सोफा सोफ़ा', clean: 'cloning clinging cleening క్లోనింగ్ క్లీనింగ్ క్లీన్ శుభ్రం క్లీనర్ क्लीनिंग क्लीन सफाई सफ़ाई', bathroom: 'బాత్రూమ్ బాత్రూం बाथरूम', kitchen: 'కిచెన్ వంటగది किचन रसोई', ac: 'ఏసీ ఏసి ఎసి एसी', fridge: 'ఫ్రిజ్ ఫ్రిడ్జ్ फ्रिज', washing: 'వాషింగ్ वॉशिंग वाशिंग', machine: 'మెషిన్ మెషీన్ मशीन', repair: 'రిపేర్ రిపేరు रिपेयर मरम्मत', tank: 'ట్యాంక్ टैंक टंकी', fan: 'ఫ్యాన్ पंखा', salon: 'సెలూన్ सैलून', pest: 'పెస్ట్ पेस्ट', tv: 'టీవీ टीवी',
  chicken: 'చికెన్ చికెను चिकन', mutton: 'మటన్ मटन', fish: 'చేప చేపలు ఫిష్ मछली फिश', milk: 'పాలు మిల్క్ दूध', egg: 'గుడ్లు కోడిగుడ్లు अंडे अंडा', curd: 'పెరుగు दही', rice: 'బియ్యం రైస్ चावल', biryani: 'బిర్యానీ बिरयानी', tomato: 'టమాటా టమోటా టమాటాలు टमाटर', onion: 'ఉల్లిపాయ ఉల్లిపాయలు प्याज', vegetables: 'కూరగాయలు सब्जी सब्ज़ी',
}).flatMap(([en, all]) => all.split(' ').map((w) => [w, en])));

const iso = (from: string, plus: number) => new Date(Date.parse(`${from}T00:00:00Z`) + plus * 864e5).toISOString().slice(0, 10), two = (n: number) => String(n).padStart(2, '0');
/** `today` is the date in India, such as 2027-01-01. */
export function understand(heard: string, today: string): Said {
  // Digits in any script, and number words, become plain digits.
  let s = ` ${heard.toLowerCase().normalize('NFC')} `.replace(/[౦-౯]/g, (c) => String(c.charCodeAt(0) - 0x0c66)).replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x0966)).replace(/\b([ap])\.\s?m\.?/g, '$1m').replace(/[,?!।"']/g, ' ').replace(/\.(?!\d)/g, ' ');
  const plain = s, ends = (w: string) => new RegExp(`(?<=\\s)(?:${w})(?=\\s)`, 'g');
  NUMBERS.forEach((w, n) => { if (n || /\b(one)\s+(o'?clock|pm|am|kg|kilo|litre|liter)\b|ఒకటి\s+గంట|एक\s+(बजे|किलो|लीटर)/.test(s)) s = s.replace(ends(w), String(n + 1)); });
  s = s.replace(/(?<=\s)दो(?=\s*$)/, ' '); // "कर दो" is not a number
  if (/कर\s+2(?=\s)/.test(s)) s = s.replace(/कर\s+2(?=\s)/g, 'कर ');
  const asked = WISH.find(([, w]) => has(plain, w))?.[0], wants = has(plain, BOOK);

  let day = '', time = '', quantity: number | null = null;
  const take = (r: RegExp) => { const m = r.exec(s); if (m) s = s.replace(m[0], ' '); return m; };
  const q = take(/(\d+(?:\.\d+)?|\bhalf(?: a)?)\s*(kgs?|kilos?|kilograms?|కిలోలు|కిలోల|కిలో|కేజీ|किलो|grams?|గ్రాములు|గ్రాముల|ग्राम|ml|litres?|liters?|లీటర్లు|లీటర్ల|లీటర్|लीटर|packets?|pieces?|ప్యాకెట్లు|పీస్|पैकेट|पीस)(?=\s)/);
  if (q) { const n = q[1]!.startsWith('half') ? 0.5 : Number(q[1]); quantity = /^(gram|ml|గ్రా|ग्राम)/.test(q[2]!) ? n / 1000 : n; }

  const date = MONTHS.map((m, i) => { const x = take(new RegExp(`(\\d{1,2})(?:st|nd|rd|th|వ)?\\s*(?:of\\s+)?(?:${m})(?=\\s)|(?<=\\s)(?:${m})\\s*(\\d{1,2})(?:st|nd|rd|th)?(?=\\s)`)); return x && [i + 1, Number(x[1] ?? x[2])]; }).find(Boolean);
  if (date && date[1]! >= 1 && date[1]! <= 31) { const y = Number(today.slice(0, 4)), at = (n: number) => `${n}-${two(date[0]!)}-${two(date[1]!)}`; day = at(y) < today ? at(y + 1) : at(y); }
  else if (has(s, AFTER)) day = iso(today, 2);
  else if (has(s, TOMORROW)) day = iso(today, 1);
  else if (has(s, TODAY)) day = today;
  else { const n = DAYS.findIndex((d) => has(s, d)); if (n >= 0) day = iso(today, ((n - new Date(`${today}T00:00:00Z`).getUTCDay() + 7) % 7) || 7); }

  const noon = has(s, NOON), late = has(s, EVENING), early = has(s, MORNING);
  const h = take(/(\d{1,2})[:.](\d{2})/) ?? take(/(?:\bat|\baround|\bby)\s+(\d{1,2})(?=\s|[ap]m)/) ?? take(/(\d{1,2})\s*(?:o ?clock|am\b|pm\b|a m\b|p m\b|గంట\S*|बजे)/) ?? (noon || late || early ? take(/(?<=\s)(\d{1,2})(?=\s)/) : null);
  if (h && Number(h[1]) <= 24) {
    let x = Number(h[1]) % 24; const m = h[2] ?? '00';
    if (x < 12 && (noon || late || (!early && x >= 1 && x <= 6))) x += 12; else if (x === 12 && early) x = 0;
    if (Number(m) < 60) time = `${two(x)}:${m}`;
  }
  const words = [...new Set(s.split(/\s+/).filter((w) => w.length > 1 && !/^\d/.test(w) && !FILL.has(w) && !DAYS.some((d) => d.split('|').includes(w))).map((w) => SAME[w] ?? w))].slice(0, 5);
  // "Order a pay phone repair" is about a service, "pay for my order" is not: what they can do with a booking wins.
  const wish: Wish = asked ?? (wants && words.length ? 'book' : words.length ? (has(plain, 'home|హోమ్|होम') && words.every((w) => /home|page|go|back|హోమ్|పేజ|होम|पेज/.test(w)) ? 'home' : 'show') : 'services');
  return { wish, words, day, time, quantity };
}

/** The service that most of the words point to. `find` asks our search for one word. `sure` when its own name has the words: nothing else may be booked by itself. */
export async function match<S extends { id: string; name: string }>(words: string[], find: (word: string) => Promise<S[]>): Promise<{ s: S; sure: boolean; /** Only some of the words are in its name: "car cleaning" finds "Sofa cleaning". */ partly: boolean; /** So many fit as well that nobody can tell which one they want: "cleaning". */ many: boolean } | null> {
  const stem = (w: string) => (/^[a-z]{5,}$/.test(w) ? w.replace(/(ings?|ers?|es|s)$/, '') : w), lists = await Promise.all(words.map((w) => find(stem(w)))), score = new Map<string, { s: S; n: number; named: number }>();
  lists.forEach((l, i) => { for (const s of l) {
    const x = score.get(s.id) ?? { s, n: 0, named: 0 }, w = stem(words[i]!), name = s.name.toLowerCase().split(/[\s,()/&-]+/), own = name.includes(words[i]!) || name.includes(w) ? 2 : w.length > 3 && name.some((y) => y.startsWith(w)) ? 1.5 : 0;
    if (w.length < 4 && !own) continue; // "ac" is also inside "spinach"
    x.n += 10 + own * 10; if (own) x.named++; score.set(s.id, x);
  } });
  const all = [...score.values()].sort((a, b) => b.n - a.n || a.s.name.length - b.s.name.length), best = all[0];
  return best ? { s: best.s, sure: best.named === words.length, partly: best.named > 0 && best.named < words.length, many: best.s.name.toLowerCase() !== words.join(' ') && all.filter((x) => x.named === best.named && x.named > 0).length > 2 } : null;
}

export type Chat = 'hello' | 'how' | 'who' | 'thanks' | 'bye' | 'yes' | 'no';
const CHAT: [Chat, string][] = [
  ['how', 'how are you|how r u|ఎలా ఉన్నావ్|ఎలా ఉన్నారు|ఎలా ఉన్నావు|బాగున్నారా|कैसे हो|कैसे हैं|कैसी हो'], ['who', 'who are you|your name|what can you do|నువ్వు ఎవరు|మీరు ఎవరు|నీ పేరు|ఏం చేయగలవు|तुम कौन|आप कौन|तुम्हारा नाम|क्या कर सकते'],
  ['thanks', 'thanks|thank you|థాంక్స్|థాంక్యూ|ధన్యవాదాలు|धन्यवाद|शुक्रिया|थैंक'], ['bye', 'bye|goodbye|stop listening|nothing|బై|ఏమీ వద్దు|बाय|कुछ नहीं'],
  ['no', 'no|nope|వద్దు|కాదు|नहीं|मत'], ['yes', 'yes|yeah|yep|ok|okay|sure|correct|అవును|సరే|ఓకే|హా|हाँ|हां|जी|ठीक|ओके'],
  ['hello', 'hello|hi|hey|good morning|good afternoon|good evening|namaste|హలో|హాయ్|నమస్తే|నమస్కారం|हेलो|हैलो|हाय|नमस्ते|नमस्कार'],
];
/** Friendly words, when that is all they said. */
export const chat = (heard: string): Chat | null => { const s = ` ${heard.toLowerCase().normalize('NFC').replace(/[,.?!।"']/g, ' ')} `; return s.trim().split(/\s+/).length > 6 || has(s, BOOK) ? null : CHAT.find(([, w]) => w.split('|').some((x) => s.includes(` ${x} `)))?.[0] ?? null; };

/** The language they name, if any. */
export const languageIn = (heard: string) => ([['te', 'telugu|తెలుగు|तेलुगु'], ['hi', 'hindi|హిందీ|हिंदी|हिन्दी'], ['en', 'english|ఇంగ్లీష్|ఇంగ్లీషు|अंग्रेज़ी|अंग्रेजी|इंग्लिश'], ['ta', 'tamil|తమిళం|तमिल'], ['kn', 'kannada|కన్నడ|कन्नड़'], ['ml', 'malayalam|మలయాళం|मलयालम'], ['mr', 'marathi|మరాఠీ|मराठी'], ['bn', 'bengali|bangla|బెంగాలీ|बंगाली'], ['gu', 'gujarati|గుజరాతీ|गुजराती'], ['pa', 'punjabi|పంజాబీ|पंजाबी'], ['ur', 'urdu|ఉర్దూ|उर्दू'], ['or', 'odia|oriya|ఒడియా|ओड़िया']] as const).find(([, w]) => has(heard.toLowerCase(), w))?.[0] ?? null;
/** 1 to 5 stars, from digits or words. */
export const starsIn = (heard: string) => { const s = ` ${heard.toLowerCase().replace(/[,.?!।]/g, ' ')} `, n = /[1-5౧-౫१-५]/.exec(s)?.[0]; if (n) return n.charCodeAt(0) < 99 ? Number(n) : (n.charCodeAt(0) & 15) - 6 * Number(n.charCodeAt(0) < 0x0a00 || n.charCodeAt(0) > 0x0c00); const i = NUMBERS.slice(0, 5).findIndex((w) => w.split('|').some((x) => s.includes(` ${x} `))); return i < 0 ? null : i + 1; };
/** What to write to the professional, after "message" or "tell them". */
export const messageIn = (heard: string) => heard.replace(/^.*?(?:tell (?:him|her|them)(?: that)?|message(?: to)?(?: the| my)?(?: professional| plumber| provider| driver| delivery (?:boy|person|man)| him| her| them)?(?: that| saying)?|మెసేజ్(?: చేయి| పంపు)?|मैसेज(?: करो| भेजो)?|संदेश(?: भेजो)?)\s*/i, '').trim();

/** What the free AI on our server understood. It only tells what was meant; the app does it. */
export interface Meant extends Omit<Said, 'wish'> { wish: Wish | 'chat'; answer: 'yes' | 'no' | null; stars: number | null; message: string; place: string; language: string | null; /** They spoke another language than the chosen one. */ other?: boolean; reply: string }
/** Languages to speak in. The phone understands the first three by itself, the others need the AI. */
export const SPOKEN = [['en', 'English'], ['te', 'తెలుగు'], ['hi', 'हिन्दी'], ['ta', 'தமிழ்'], ['kn', 'ಕನ್ನಡ'], ['ml', 'മലയാളം'], ['mr', 'मराठी'], ['bn', 'বাংলা'], ['gu', 'ગુજરાતી'], ['pa', 'ਪੰਜਾਬੀ'], ['ur', 'اردو'], ['or', 'ଓଡ଼ିଆ']] as const;

const NAME = 'shaan|shan|shaun|shawn|sean|saan|san|shaam|shahn|shon|షాన్|శాన్|సాన్|షాను|शान|शाान|सान|शॉन|ஷான்|ಶಾನ್|ഷാൻ|শান|શાન|ਸ਼ਾਨ|شان', HEY = 'hey|hi|hello|ok|okay|hay|హే|హెయ్|హాయ్|హలో|ఓకే|हे|हाय|हेलो|हैलो|ओके|ஹே|ஹாய்|ಹೇ|ഹേ|হে|হাই|હે|ਹੇ|ہے|ہیلو', THERE = /^(?:are you (?:there|here)|you there|can you hear me|ఉన్నావా|ఉన్నారా|ఉన్నావ|వింటున్నావా|हो क्या|क्या तुम हो|सुन रहे हो|सुनो)/;
const CALL = `${HEY}|he|hei|hai|hye|heya|హై|హాయి|హేయి|ఏయ్|ఏ|है|हाई|हेय|ए|ऐ`, LIKE = `${NAME}|s[hc]?(?:a|aa|aah|ah|au|aw|ea|o|u|ho|hau)(?:n|nn|ne|m|nt|nd)|shah?|chan|chaan|jaan|seen|షా|షాం|షాన|షన్|శన్|సన్|శాను|ష్యాన్|శాం|చాన్|షాంగ్|शा|शाम|शन|सन|शानू|शाह|श्यान|चान|षान`;
/**
 * Whether somebody called the assistant. "Hey Shaan" and "Shaan, are you there?" do, and so does "Shaan, book a plumber". The name alone does not.
 * Gives what they said after it, or null when nobody called.
 */
export function called(heard: string): string | null {
  if (heard.includes('\n')) return heard.split('\n').map(called).find((x) => x !== null) ?? null; // several guesses of the same words
  const s = heard.toLowerCase().normalize('NFC').replace(/[,.?!।"']/g, ' ').replace(/\s+/g, ' ').trim(), m = new RegExp(`(?:^|\\s)(?:(${HEY})\\s+)?(?:${NAME})(?=\\s|$)\\s*(.*)$`).exec(s);
  // After "hey", the phone may write the name as another word, or both as one: "hey son", "hey Sean", "heyshaan".
  const near = new RegExp(`(?:^|\\s)(?:${CALL})\\s*(?:${LIKE})(?=\\s|$)\\s*(.*)$`).exec(s);
  if (near) { const more = near[1]!.trim(); return THERE.test(more) ? '' : more; }
  if (!m) return null;
  const rest = m[2]!.trim();
  if (THERE.test(rest)) return '';
  if (m[1]) return rest;
  return rest && (has(rest, BOOK) || WISH.some(([, w]) => has(rest, w)) || /^(?:can|could|please|tell|show|i|what|how)\b/.test(rest)) ? rest : null;
}

const single = (s: string) => s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean), STOP = 'stop|wait|hold on|ఆపు|ఆగు|ఆగండి|रुको|रुकिए|बस', SHORT = `${STOP}|yes|no|cancel|అవును|వద్దు|కాదు|हाँ|हां|नहीं`;
/** The microphone also hears the phone itself. This leaves only what the customer said while the phone was saying `own`. */
export function beyond(heard: string, own: string) {
  const mine = single(own), said = single(heard); let at = 0, lead = 0, missed = 0;
  for (let i = 0; i < said.length && missed < 2; i++) {
    const w = said[i]!, j = mine.findIndex((o, k) => k >= at && k < at + 6 && (o === w || (w.length > 3 && o.slice(0, 3) === w.slice(0, 3))));
    if (j >= 0) { at = j + 1; lead = i + 1; missed = 0; } else missed++;
  }
  return said.slice(lead).join(' ');
}
/** Whether that is enough to stop speaking: two words, or a clear short one. */
export const interrupts = (rest: string) => rest.includes(' ') || SHORT.split('|').includes(rest);
export const onlyStop = (s: string) => STOP.split('|').includes(single(s).join(' '));
/** Whether the words need the earlier ones to be understood: "the same one", "make it 5 o'clock instead". */
export const pointsBack = (s: string) => /\b(same|instead|that one|this one|make it|change it|earlier|previous|before)\b|అదే|దాన్ని|బదులు|ముందు చెప్పిన|वही|उसी|उसको|बजाय|पहले वाला/.test(s.toLowerCase().normalize('NFC'));
/** They do not want what was offered, and have not said yet what they want. */
export const another = (s: string) => /^(?:no )?(?:i (?:want|need) )?(?:change(?: it| this| that)?|something else|another(?: one)?|a different one|different(?: one)?|not (?:this|that)(?: one)?|other(?: one)?|వేరేది|వేరే|ఇది కాదు|మార్చు|दूसरा|कुछ और|यह नहीं|बदलो)(?: please)?$/.test(single(s).join(' '));
/** "Repeat", "say that again": it says its last answer once more. */
export const wantsAgain = (s: string) => /^(?:(?:please|can you|could you|sorry) )*(?:repeat(?: (?:it|that|again|please|the answer|your answer))*|say (?:it|that) again|tell me again|come again|once more|once again|what did you say|pardon|మళ్ళీ చెప్పు|మళ్లీ చెప్పు|మళ్ళీ చెప్పండి|మళ్లీ చెప్పండి|ఇంకోసారి చెప్పు|ఇంకోసారి చెప్పండి|ఏమన్నావు|ఏమన్నారు|రిపీట్|फिर से बोलो|फिर से बोलिए|फिर से कहो|दोबारा बोलो|दोबारा बोलिए|एक बार और|क्या कहा|रिपीट)(?: please)?$/.test(single(s).join(' '));
