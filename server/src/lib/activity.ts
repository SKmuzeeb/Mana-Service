import type { AuthUser } from '../auth.ts';
import { pool, type Db, type Row } from '../db.ts';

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

/** Notifies every active team member whose role holds the permission. */
export function notifyTeam(permission: string, n: { type: string; title: string; body?: string; link?: string }, db: Db = pool, except?: string) {
  return db.query(`INSERT INTO notifications (user_id, type, title, body, link)
    SELECT u.id, $2, $3, $4, $5 FROM users u JOIN role_permissions rp ON rp.role_id = u.role_id AND rp.permission_key = $1
    WHERE u.is_active AND u.id IS DISTINCT FROM $6::uuid`, [permission, n.type, n.title, n.body ?? '', n.link ?? null, except ?? null]);
}
/** Notifies the app user behind a customer or provider, if they have an account. Their phone shows it too. */
export function notifyProfile(table: 'customers' | 'providers', id: string | null, n: { type: string; title: string; body?: string; link?: string }, db: Db = pool) {
  return id ? db.query(`INSERT INTO notifications (user_id, type, title, body, link, push_due) SELECT user_id, $2, $3, $4, $5, true FROM ${table} WHERE id = $1 AND user_id IS NOT NULL`,
    [id, n.type, n.title, n.body ?? '', n.link ?? null]) : undefined;
}

const NEWS = {
  accepted: {
    en: ['Hurray! Your booking is accepted', '{name} accepted your booking {code}. We are coming soon!'],
    te: ['సూపర్! మీ బుకింగ్ ఓకే అయింది', '{name} మీ బుకింగ్ {code} తీసుకున్నారు. త్వరలో వస్తున్నాం!'],
    hi: ['हुर्रे! आपकी बुकिंग स्वीकार हो गई', '{name} ने आपकी बुकिंग {code} स्वीकार कर ली है। हम जल्द आ रहे हैं!'],
  },
  startcode: { en: ['Your start code is {pin}', 'Tell {name} this code when they reach you for {code}. The work can then start.'], te: ['మీ స్టార్ట్ కోడ్ {pin}', '{code} పని కోసం {name} మీ దగ్గరికి వచ్చాక ఈ కోడ్ చెప్పండి. అప్పుడు పని మొదలవుతుంది.'], hi: ['आपका शुरुआती कोड {pin} है', '{code} के लिए {name} आपके पास पहुंचें, तब यह कोड बताएं। फिर काम शुरू होगा।'] },
  unpaid: { en: ['Your booking was not completed', 'We did not get the advance for {code}, so nobody was sent. You can book again any time.'], te: ['మీ బుకింగ్ పూర్తి కాలేదు', '{code} అడ్వాన్స్ రాలేదు, అందుకే ఎవరినీ పంపలేదు. ఎప్పుడైనా మళ్లీ బుక్ చేయవచ్చు.'], hi: ['आपकी बुकिंग पूरी नहीं हुई', '{code} का एडवांस नहीं मिला, इसलिए किसी को नहीं भेजा गया। आप कभी भी फिर बुक कर सकते हैं।'] },
  paid: { en: ['We received {amount} for {code}', ''], te: ['{code} కోసం {amount} వచ్చింది', ''], hi: ['{code} के लिए {amount} मिल गए', ''] },
  started: { en: ['Work has started', 'Please pay {amount} in the app. You then get a code to give when the work is done.'], te: ['పని మొదలైంది', 'యాప్‌లో {amount} పే చేయండి. తర్వాత మీకు ఒక కోడ్ వస్తుంది, పని పూర్తయ్యాక అది చెప్పండి.'], hi: ['काम शुरू हो गया', 'कृपया ऐप में {amount} का भुगतान करें। फिर आपको एक कोड मिलेगा, जो काम पूरा होने पर देना है।'] },
  underway: { en: ['Work has started', 'The work for {code} is under way.'], te: ['పని మొదలైంది', '{code} పని జరుగుతోంది.'], hi: ['काम शुरू हो गया', '{code} का काम चल रहा है।'] },
  code: { en: ['Your finish code is {pin}', 'Give it to the professional only when the work for {code} is done.'], te: ['మీ ఫినిష్ కోడ్ {pin}', '{code} పని పూర్తయ్యాకే ఈ కోడ్‌ను పని చేసిన వ్యక్తికి చెప్పండి.'], hi: ['आपका समापन कोड {pin} है', '{code} का काम पूरा होने पर ही यह कोड कारीगर को दें।'] },
  done: { en: ['Your job is done', 'Thank you for choosing Homiwell. Tap to rate the work.'], te: ['మీ పని పూర్తయింది', 'హోమీవెల్‌లో బుక్ చేసినందుకు థ్యాంక్స్. రేటింగ్ ఇవ్వడానికి నొక్కండి.'], hi: ['आपका काम पूरा हो गया', 'होमीवेल चुनने के लिए धन्यवाद। रेटिंग देने के लिए टैप करें।'] },
  bill: { en: ['Your bill is ready', 'Bill {number} for {code}: {amount}, paid. Tap to see it.'], te: ['మీ బిల్లు రెడీ', '{code} కోసం బిల్లు {number}: {amount}, పేమెంట్ అయింది. చూడటానికి నొక్కండి.'], hi: ['आपका बिल तैयार है', '{code} का बिल {number}: {amount}, भुगतान हो गया। देखने के लिए टैप करें।'] },
} as const;
/** The moments a customer waits for, in their own language. */
export async function tellCustomer(b: Row, what: keyof typeof NEWS, words: Record<string, string>, db: Db = pool) {
  const u = (await db.query('SELECT u.language FROM customers c JOIN users u ON u.id = c.user_id WHERE c.id = $1', [b.customer_id])).rows[0];
  if (!u) return;
  const [title, body] = (NEWS[what][u.language as 'en'] ?? NEWS[what].en).map((s) => s.replace(/\{(\w+)\}/g, (_, k) => ({ code: b.code, ...words })[k as 'code'] ?? '')) as [string, string];
  await notifyProfile('customers', b.customer_id, { type: 'booking', title, body, link: b.id }, db);
}
