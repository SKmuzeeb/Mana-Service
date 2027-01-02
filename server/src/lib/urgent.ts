// A provider was treated badly. The office gets an email at once, besides the popup in Admin.
import { config } from '../config.ts';
import { rows } from '../db.ts';
import { button, esc, layout, mailReady, sendMail, sent } from './mail.ts';

export async function mailUrgent(x: { id: string; subject: string; name: string; phone: string | null; code?: string; customer?: string; customerPhone?: string | null; text: string }) {
  try {
    if (!config.isTest && !mailReady()) return;
    const team = (await rows(`SELECT DISTINCT u.email FROM users u JOIN role_permissions rp ON rp.role_id = u.role_id AND rp.permission_key = 'tickets.manage' WHERE u.user_type = 'admin' AND u.is_active AND u.email IS NOT NULL`)).map((r) => r.email);
    if (!team.length) return;
    const link = config.SITE_URL ? `${config.SITE_URL}/admin/tickets?ticket=${x.id}` : '';
    const lines = [['Provider', [x.name, x.phone].filter(Boolean).join(', ')], ['Booking', x.code], ['Customer', [x.customer, x.customerPhone].filter(Boolean).join(', ')]].filter(([, v]) => v) as [string, string][];
    const m = { to: team.join(', '), subject: `URGENT: ${x.name} reports bad behaviour${x.code ? ` on ${x.code}` : ''}`, text: `${x.subject}\n\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${x.text}\n\nPlease call the provider now.\n${link}`,
      html: layout(`<p style="margin:0 0 16px;font-size:16px;font-weight:bold;color:#A3271F">Please call the provider now.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin:0 0 18px">${lines.map(([k, v]) => `<tr><td style="padding:8px 0;border-top:1px solid #EEEAE2;color:#6b6963">${k}</td><td align="right" style="padding:8px 0;border-top:1px solid #EEEAE2;font-weight:bold">${esc(v)}</td></tr>`).join('')}</table>${x.text ? `<p style="margin:0 0 18px;padding:14px 18px;background:#F8F6F2;border-radius:12px;font-size:15px;line-height:23px;white-space:pre-line">${esc(x.text)}</p>` : ''}${link && button(link, 'Open the ticket')}`, { title: x.subject, pre: `${x.name} needs help`, note: 'You get this because your role answers tickets.' }) };
    if (config.isTest) sent.push(m); else await sendMail(m);
  } catch { /* sendMail has written down why, and the popup in Admin is there */ }
}
