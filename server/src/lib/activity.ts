import type { AuthUser } from '../auth.ts';
import { pool, type Db, type Row } from '../db.ts';
import { isDelivery } from './groups.ts';

export function audit(user: AuthUser | null, action: string, entityType: string, entityId: string | null, summary: string, changes?: Row, db: Db = pool, ip?: string) {
  return db.query('INSERT INTO audit_logs (actor_id, actor_name, action, entity_type, entity_id, summary, changes, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [user?.id ?? null, user?.name ?? 'System', action, entityType, entityId, summary, changes ? JSON.stringify(changes) : null, ip ?? null]);
}

/** Before/after of the fields that actually changed. */
export function diff(before: Row, after: Row, fields: string[]) {
  const out: Row = {};
  for (const f of fields) if (JSON.stringify(before[f]) !== JSON.stringify(after[f])) out[f] = { from: before[f] ?? null, to: after[f] ?? null };
  return Object.keys(out).length ? out : undefined;
}

/** Notifies every active team member whose role holds the permission. News about bookings also goes to those who only assign people. */
export function notifyTeam(permission: string, n: { type: string; title: string; body?: string; link?: string }, db: Db = pool, except?: string) {
  return db.query(`INSERT INTO notifications (user_id, type, title, body, link)
    SELECT u.id, $2, $3, $4, $5 FROM users u WHERE EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = u.role_id AND (rp.permission_key = $1 OR $1 = 'bookings.manage' AND rp.permission_key = 'bookings.assign'))
    AND u.is_active AND u.id IS DISTINCT FROM $6::uuid`, [permission, n.type, n.title, n.body ?? '', n.link ?? null, except ?? null]);
}
/** Notifies the app user behind a customer or provider, if they have an account. Their phone shows it too. */
export function notifyProfile(table: 'customers' | 'providers' | 'owners', id: string | null, n: { type: string; title: string; body?: string; link?: string }, db: Db = pool) {
  // The real clock, not the start of the transaction, so that two messages of one moment stay in their order.
  return id ? db.query(`INSERT INTO notifications (user_id, type, title, body, link, push_due, created_at) SELECT user_id, $2, $3, $4, $5, true, clock_timestamp() FROM ${table} WHERE id = $1 AND user_id IS NOT NULL`,
    [id, n.type, n.title, n.body ?? '', n.link ?? null]) : undefined;
}

const NEWS = {
  shopyes: { en: ['{shop} accepted your order', '{code} is being packed. We are calling a delivery person now.'], te: ['{shop} మీ ఆర్డర్ తీసుకున్నారు', '{code} ప్యాక్ చేస్తున్నారు. డెలివరీ వ్యక్తికి కాల్ చేస్తున్నాం.'], hi: ['{shop} ने आपका ऑर्डर ले लिया', '{code} पैक हो रहा है। हम डिलीवरी वाले को बुला रहे हैं।'] },
  accepted: {
    en: ['Hurray! Your booking is accepted', '{name} accepted your booking {code}. We are coming soon!'],
    te: ['సూపర్! మీ బుకింగ్ ఓకే అయింది', '{name} మీ బుకింగ్ {code} తీసుకున్నారు. త్వరలో వస్తున్నాం!'],
    hi: ['हुर्रे! आपकी बुकिंग स्वीकार हो गई', '{name} ने आपकी बुकिंग {code} स्वीकार कर ली है। हम जल्द आ रहे हैं!'],
  },
  startcode: { en: ['Your start code is {pin}', 'Tell {name} this code when they reach you for {code}. The work can then start.'], te: ['మీ స్టార్ట్ కోడ్ {pin}', '{code} పని కోసం {name} మీ దగ్గరికి వచ్చాక ఈ కోడ్ చెప్పండి. అప్పుడు పని మొదలవుతుంది.'], hi: ['आपका शुरुआती कोड {pin} है', '{code} के लिए {name} आपके पास पहुंचें, तब यह कोड बताएं। फिर काम शुरू होगा।'] },
  unpaid: { en: ['Your booking was not completed', 'We did not get the advance for {code}, so nobody was sent. You can book again any time.'], te: ['మీ బుకింగ్ పూర్తి కాలేదు', '{code} అడ్వాన్స్ రాలేదు, అందుకే ఎవరినీ పంపలేదు. ఎప్పుడైనా మళ్లీ బుక్ చేయవచ్చు.'], hi: ['आपकी बुकिंग पूरी नहीं हुई', '{code} का एडवांस नहीं मिला, इसलिए किसी को नहीं भेजा गया। आप कभी भी फिर बुक कर सकते हैं।'] },
  paid: { en: ['We received {amount} for {code}', ''], te: ['{code} కోసం {amount} వచ్చింది', ''], hi: ['{code} के लिए {amount} मिल गए', ''] },
  started: { en: ['Work has started', 'Please pay {amount} in the app. You then get a code to give when the work is done.'], te: ['పని మొదలైంది', 'యాప్‌లో {amount} పే చేయండి. తర్వాత మీకు ఒక కోడ్ వస్తుంది, పని పూర్తయ్యాక అది చెప్పండి.'], hi: ['काम शुरू हो गया', 'कृपया ऐप में {amount} का भुगतान करें। फिर आपको एक कोड मिलेगा, जो काम पूरा होने पर देना है।'] },
  startedpay: { en: ['Work has started', 'Please pay {amount} in the app for {code}.'], te: ['పని మొదలైంది', '{code} కోసం యాప్‌లో {amount} పే చేయండి.'], hi: ['काम शुरू हो गया', 'कृपया ऐप में {code} के लिए {amount} का भुगतान करें।'] },
  payask: { en: ['Pay {amount} for {code}', 'Tap here to pay in the app.'], te: ['{code} కోసం {amount} పే చేయండి', 'యాప్‌లో పే చేయడానికి ఇక్కడ నొక్కండి.'], hi: ['{code} के लिए {amount} का भुगतान करें', 'ऐप में भुगतान करने के लिए यहाँ दबाएँ।'] },
  underway: { en: ['Work has started', 'The work for {code} is under way.'], te: ['పని మొదలైంది', '{code} పని జరుగుతోంది.'], hi: ['काम शुरू हो गया', '{code} का काम चल रहा है।'] },
  code: { en: ['Your finish code is {pin}', 'Give it to the professional only when the work for {code} is done.'], te: ['మీ ఫినిష్ కోడ్ {pin}', '{code} పని పూర్తయ్యాకే ఈ కోడ్‌ను పని చేసిన వ్యక్తికి చెప్పండి.'], hi: ['आपका समापन कोड {pin} है', '{code} का काम पूरा होने पर ही यह कोड कारीगर को दें।'] },
  onway: { en: ['{name} is on the way', 'For {code}, planned at {time}. Keep your start code ready.'], te: ['{name} బయలుదేరారు', '{code} పని కోసం {time}కి వస్తున్నారు. మీ స్టార్ట్ కోడ్ రెడీగా ఉంచండి.'], hi: ['{name} रास्ते में हैं', '{code} के लिए, समय {time}। अपना शुरुआती कोड तैयार रखें।'] },
  soon: { en: ['Your visit is at {time}', '{name} is coming for {code}.'], te: ['మీ పని {time}కి ఉంది', '{code} కోసం {name} వస్తారు.'], hi: ['आपका काम {time} बजे है', '{code} के लिए {name} आएंगे।'] },
  nobody: { en: ['We are sorry, nobody could come yet', 'We did not find anyone in time for {code}. Our office has been told.'], te: ['సారీ, ఇంకా ఎవరూ దొరకలేదు', '{code} కోసం టైమ్‌కి ఎవరూ దొరకలేదు. మా ఆఫీస్‌కి చెప్పాం.'], hi: ['माफ़ करें, अभी कोई नहीं आ सका', '{code} के लिए समय पर कोई नहीं मिला। हमारे ऑफ़िस को बता दिया है।'] },
  refundsoon: { en: ['{amount} is coming back to you', '{code} was cancelled, so we are returning what you paid. We tell you when it is sent.'], te: ['మీ {amount} తిరిగి వస్తుంది', '{code} క్యాన్సిల్ అయింది, అందుకే మీరు కట్టిన డబ్బు తిరిగి పంపుతున్నాం. పంపిన వెంటనే మీకు చెప్తాం.'], hi: ['आपके {amount} वापस आ रहे हैं', '{code} रद्द हो गया, इसलिए आपका दिया पैसा हम लौटा रहे हैं। भेजते ही आपको बताएंगे।'] },
  refunded: { en: ['We sent back {amount}', 'It is the refund for {code}. Your bank may take a few days to show it.'], te: ['{amount} తిరిగి పంపాం', 'ఇది {code} రీఫండ్. బ్యాంక్‌లో కనిపించడానికి కొన్ని రోజులు పట్టవచ్చు.'], hi: ['{amount} वापस भेज दिए', 'यह {code} का रिफ़ंड है। बैंक में दिखने में कुछ दिन लग सकते हैं।'] },
  onwaynow: { en: ['{name} is on the way with your order', '{code} is coming to you now. Keep your delivery code ready.'], te: ['{name} మీ ఆర్డర్‌తో బయలుదేరారు', '{code} ఇప్పుడే వస్తోంది. మీ డెలివరీ కోడ్ రెడీగా ఉంచండి.'], hi: ['{name} आपका ऑर्डर लेकर निकल गए हैं', '{code} अभी आ रहा है। अपना डिलीवरी कोड तैयार रखें।'] },
  done: { en: ['Your job is done', 'Thank you for choosing Shaan. Tap to rate the work.'], te: ['మీ పని పూర్తయింది', 'షాన్‌లో బుక్ చేసినందుకు థ్యాంక్స్. రేటింగ్ ఇవ్వడానికి నొక్కండి.'], hi: ['आपका काम पूरा हो गया', 'शान चुनने के लिए धन्यवाद। रेटिंग देने के लिए टैप करें।'] },
  bill: { en: ['Your bill is ready', 'Bill {number} for {code}: {amount}, paid. Tap to see it.'], te: ['మీ బిల్లు రెడీ', '{code} కోసం బిల్లు {number}: {amount}, పేమెంట్ అయింది. చూడటానికి నొక్కండి.'], hi: ['आपका बिल तैयार है', '{code} का बिल {number}: {amount}, भुगतान हो गया। देखने के लिए टैप करें।'] },
} as const;
/** The same moments when something is brought to the door. */
const DELIVERIES: Partial<Record<keyof typeof NEWS, Record<'en' | 'te' | 'hi', readonly [string, string]>>> = {
  accepted: { en: ['Hurray! Your order is accepted', '{name} accepted your order {code} and will bring it.'], te: ['సూపర్! మీ ఆర్డర్ ఓకే అయింది', '{name} మీ ఆర్డర్ {code} తీసుకున్నారు, తెచ్చి ఇస్తారు.'], hi: ['हुर्रे! आपका ऑर्डर स्वीकार हो गया', '{name} ने आपका ऑर्डर {code} ले लिया है और लेकर आएंगे।'] },
  startcode: { en: ['Your delivery code is {pin}', 'Tell {name} this code when they reach you with {code}.'], te: ['మీ డెలివరీ కోడ్ {pin}', '{code} ఆర్డర్‌తో {name} వచ్చాక ఈ కోడ్ చెప్పండి.'], hi: ['आपका डिलीवरी कोड {pin} है', '{code} लेकर {name} पहुंचें, तब यह कोड बताएं।'] },
  unpaid: { en: ['Your order was not completed', 'We did not get the advance for {code}, so nobody was sent. You can order again any time.'], te: ['మీ ఆర్డర్ పూర్తి కాలేదు', '{code} అడ్వాన్స్ రాలేదు, అందుకే ఎవరినీ పంపలేదు. ఎప్పుడైనా మళ్లీ ఆర్డర్ చేయవచ్చు.'], hi: ['आपका ऑर्डर पूरा नहीं हुआ', '{code} का एडवांस नहीं मिला, इसलिए किसी को नहीं भेजा गया। आप कभी भी फिर ऑर्डर कर सकते हैं।'] },
  started: { en: ['Your order is at your door', 'Please pay {amount} in the app. You then get a code to give when you have everything.'], te: ['మీ ఆర్డర్ వచ్చింది', 'యాప్‌లో {amount} పే చేయండి. తర్వాత ఒక కోడ్ వస్తుంది, అన్నీ చేతికి వచ్చాక అది చెప్పండి.'], hi: ['आपका ऑर्डर दरवाजे पर है', 'कृपया ऐप में {amount} का भुगतान करें। फिर एक कोड मिलेगा, जो सब कुछ मिलने पर देना है।'] },
  startedpay: { en: ['Your order is at your door', 'Please pay {amount} in the app for {code}.'], te: ['మీ ఆర్డర్ వచ్చింది', '{code} కోసం యాప్‌లో {amount} పే చేయండి.'], hi: ['आपका ऑर्डर दरवाजे पर है', 'कृपया ऐप में {code} के लिए {amount} का भुगतान करें।'] },
  underway: { en: ['Your order is at your door', '{code} has reached you.'], te: ['మీ ఆర్డర్ వచ్చింది', '{code} మీ దగ్గరికి వచ్చింది.'], hi: ['आपका ऑर्डर दरवाजे पर है', '{code} आप तक पहुंच गया है।'] },
  code: { en: ['Your finish code is {pin}', 'Give it only when you have everything from {code}.'], te: ['మీ ఫినిష్ కోడ్ {pin}', '{code} ఆర్డర్‌లోని అన్నీ చేతికి వచ్చాకే ఈ కోడ్ చెప్పండి.'], hi: ['आपका समापन कोड {pin} है', '{code} का सब कुछ मिलने पर ही यह कोड दें।'] },
  onway: { en: ['{name} is on the way with your order', '{code} comes at {time}. Keep your delivery code ready.'], te: ['{name} మీ ఆర్డర్‌తో బయలుదేరారు', '{code} {time}కి వస్తుంది. మీ డెలివరీ కోడ్ రెడీగా ఉంచండి.'], hi: ['{name} आपका ऑर्डर लेकर निकल गए हैं', '{code} {time} बजे आएगा। अपना डिलीवरी कोड तैयार रखें।'] },
  nobody: { en: ['We are still looking for someone', 'Nobody has taken {code} yet. Our office has been told and will help.'], te: ['ఇంకా ఎవరినో వెతుకుతున్నాం', '{code} ఆర్డర్ ఇంకా ఎవరూ తీసుకోలేదు. మా ఆఫీస్‌కి చెప్పాం, వాళ్లు చూసుకుంటారు.'], hi: ['हम अभी किसी को ढूंढ रहे हैं', '{code} अभी किसी ने नहीं लिया। हमारे ऑफिस को बता दिया है, वे मदद करेंगे।'] },
  soon: { en: ['Your delivery is at {time}', '{name} is bringing {code}.'], te: ['మీ డెలివరీ {time}కి ఉంది', '{name} {code} తెస్తున్నారు.'], hi: ['आपकी डिलीवरी {time} बजे है', '{name} {code} ला रहे हैं।'] },
  done: { en: ['Your order is delivered', 'Thank you for choosing Shaan. Tap to rate it.'], te: ['మీ ఆర్డర్ డెలివరీ అయింది', 'షాన్‌లో ఆర్డర్ చేసినందుకు థ్యాంక్స్. రేటింగ్ ఇవ్వడానికి నొక్కండి.'], hi: ['आपका ऑर्डर पहुंच गया', 'शान चुनने के लिए धन्यवाद। रेटिंग देने के लिए टैप करें।'] },
};
const JOBS = {
  packed: { en: ['{code} is ready to collect', '{shop} has packed it.'], te: ['{code} రెడీగా ఉంది, తీసుకెళ్లండి', '{shop} ప్యాక్ చేశారు.'], hi: ['{code} तैयार है, ले जाएं', '{shop} ने पैक कर दिया है।'] },
  soon: { en: ['Your job is at {time}', '{code} starts soon. Tap "I am on the way" when you leave.'], te: ['మీ పని {time}కి ఉంది', '{code} త్వరలో మొదలవుతుంది. బయలుదేరినప్పుడు "బయలుదేరాను" నొక్కండి.'], hi: ['आपका काम {time} बजे है', '{code} जल्द शुरू होगा। निकलते समय "मैं निकल गया" दबाएं।'] },
  lateorder: { en: ['{code} is not delivered yet', 'The customer is waiting. Take it to them now, or call them if you are late.'], te: ['{code} ఇంకా డెలివరీ కాలేదు', 'కస్టమర్ వెయిట్ చేస్తున్నారు. ఇప్పుడే తీసుకెళ్లండి, లేట్ అయితే వాళ్లకి కాల్ చేయండి.'], hi: ['{code} अभी नहीं पहुंचा', 'ग्राहक इंतज़ार कर रहे हैं। अभी ले जाएं, देर हो तो उन्हें कॉल करें।'] },
  late: { en: ['You have not started {code}', 'It was planned for {time}. Start the job, or call the customer if you are late.'], te: ['{code} పని ఇంకా మొదలుపెట్టలేదు', 'ఇది {time}కి ఉంది. పని మొదలుపెట్టండి, లేట్ అయితే కస్టమర్‌కి కాల్ చేయండి.'], hi: ['आपने {code} शुरू नहीं किया', 'यह {time} बजे था। काम शुरू करें, या देर हो तो ग्राहक को कॉल करें।'] },
} as const;
/** For the owner of a stall or restaurant. */
const SHOP = {
  cancelled: { en: ['Order {code} was cancelled', 'Please do not prepare it.'], te: ['ఆర్డర్ {code} క్యాన్సిల్ అయింది', 'దీన్ని తయారు చేయకండి.'], hi: ['ऑर्डर {code} रद्द हो गया', 'कृपया इसे तैयार न करें।'] },
  rider: { en: ['{name} is coming to collect {code}', 'Please keep it ready.'], te: ['{code} తీసుకోవడానికి {name} వస్తున్నారు', 'రెడీగా ఉంచండి.'], hi: ['{name} {code} लेने आ रहे हैं', 'कृपया तैयार रखें।'] },
  sent: { en: ['We sent you {amount}', '{to} {ref}'], te: ['మీకు {amount} పంపాం', '{to} {ref}'], hi: ['हमने आपको {amount} भेज दिए', '{to} {ref}'] },
  notsent: { en: ['Your withdrawal of {amount} was not sent', '{why}. The money is back in your wallet.'], te: ['మీ {amount} పంపలేకపోయాం', '{why}. డబ్బు మళ్లీ మీ వాలెట్‌లో ఉంది.'], hi: ['आपके {amount} नहीं भेजे गए', '{why}. पैसा आपके वॉलेट में वापस है।'] },
  live: { en: ['{shop} is open on Shaan', 'Customers can order from you now. Keep this phone near you.'], te: ['{shop} షాన్‌లో మొదలైంది', 'కస్టమర్లు ఇప్పుడు ఆర్డర్ చేయవచ్చు. ఈ ఫోన్ దగ్గర ఉంచుకోండి.'], hi: ['{shop} शान पर चालू है', 'ग्राहक अब आपसे ऑर्डर कर सकते हैं। यह फोन पास रखें।'] },
  change: { en: ['Please change something in {shop}', '{why}'], te: ['{shop} వివరాల్లో కొంచెం మార్చాలి', '{why}'], hi: ['{shop} की जानकारी में कुछ बदलें', '{why}'] },
} as const;
/** About the wallet of a customer. */
const PURSE = {
  friend: { en: ['{amount} added to your wallet', '{name} joined Shaan with your code. Use it for your next booking.'], te: ['మీ వాలెట్‌లో {amount} వచ్చాయి', '{name} మీ కోడ్‌తో షాన్‌లో చేరారు. తర్వాతి బుకింగ్‌కి వాడుకోండి.'], hi: ['आपके वॉलेट में {amount} आ गए', '{name} आपके कोड से शान पर आए। अगली बुकिंग में इस्तेमाल करें।'] },
  back: { en: ['{amount} is back in your wallet', '{code} did not go ahead. You can use it for your next booking.'], te: ['{amount} మళ్లీ మీ వాలెట్‌లోకి వచ్చాయి', '{code} జరగలేదు. తర్వాతి బుకింగ్‌కి వాడుకోవచ్చు.'], hi: ['{amount} आपके वॉलेट में वापस आ गए', '{code} नहीं हुआ। अगली बुकिंग में इस्तेमाल कर सकते हैं।'] },
  sent: { en: ['We sent you {amount}', '{to} {ref}'], te: ['మీకు {amount} పంపాం', '{to} {ref}'], hi: ['हमने आपको {amount} भेज दिए', '{to} {ref}'] },
  notsent: { en: ['Your withdrawal of {amount} was not sent', '{why}. The money is back in your wallet.'], te: ['మీ {amount} పంపలేకపోయాం', '{why}. డబ్బు మళ్లీ మీ వాలెట్‌లో ఉంది.'], hi: ['आपके {amount} नहीं भेजे गए', '{why}. पैसा आपके वॉलेट में वापस है।'] },
} as const;
export const tellWallet = (customerId: string, what: keyof typeof PURSE, words: Record<string, string>, db: Db) => tell('customers', { id: 'wallet', code: words.code }, customerId, PURSE[what], words, db, 'wallet');
/** About visits that come again by themselves. */
const AGAIN = {
  booked: { en: ['Your next visit is booked', '{service} on {date} at {time}. You can move or cancel it.'], te: ['మీ తర్వాతి పని బుక్ అయింది', '{service}, {date}, {time}. టైమ్ మార్చవచ్చు లేదా క్యాన్సిల్ చేయవచ్చు.'], hi: ['आपकी अगली विज़िट बुक हो गई', '{service}, {date}, {time} बजे। समय बदल या रद्द कर सकते हैं।'] },
  missed: { en: ['We could not book your next visit', '{service} on {date} at {time} is not possible. We book the one after it.'], te: ['మీ తర్వాతి పని బుక్ చేయలేకపోయాం', '{service}, {date}, {time} కుదరలేదు. దాని తర్వాతది బుక్ చేస్తాం.'], hi: ['आपकी अगली विज़िट बुक नहीं हो सकी', '{service}, {date}, {time} बजे संभव नहीं है। हम उसके बाद वाली बुक करेंगे।'] },
} as const;
export const tellRepeat = (b: Row, what: keyof typeof AGAIN, words: Record<string, string>, db: Db) => tell('customers', b, b.customer_id, AGAIN[what], words, db, b.id ? 'booking' : 'repeat');
export const tellShop = async (stallId: string | null, what: keyof typeof SHOP, words: Record<string, string>, db: Db, b: Row = {}) => { const id = stallId && (await db.query('SELECT owner_id FROM stalls WHERE id = $1', [stallId])).rows[0]?.owner_id; if (id) await tell('owners', b, id, SHOP[what], words, db, b.id ? 'booking' : 'stall'); };
/** The moments a customer waits for, in their own language. */
export const tellCustomer = (b: Row, what: keyof typeof NEWS, words: Record<string, string>, db: Db = pool) => tell('customers', b, b.customer_id, (isDelivery(b) && DELIVERIES[what]) || NEWS[what], words, db);
/** The same for the provider of a job. */
export const tellProvider = (b: Row, what: keyof typeof JOBS, words: Record<string, string>, db: Db = pool) => tell('providers', b, b.provider_id, JOBS[what], words, db);
async function tell(table: 'customers' | 'providers' | 'owners', b: Row, id: string | null, says: Record<'en' | 'te' | 'hi', readonly [string, string]>, words: Record<string, string>, db: Db, type = 'booking') {
  const u = (await db.query(`SELECT u.language FROM ${table} c JOIN users u ON u.id = c.user_id WHERE c.id = $1`, [id])).rows[0];
  if (!u) return;
  const [title, body] = (says[u.language as 'en'] ?? says.en).map((s) => s.replace(/\{(\w+)\}/g, (_, k) => ({ code: b.code, ...words })[k as 'code'] ?? '')) as [string, string];
  await notifyProfile(table, id, { type, title, body, link: b.id }, db);
}
