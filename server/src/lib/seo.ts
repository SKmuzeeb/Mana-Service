// What search engines and link previews read: the title and description of each page, robots.txt and sitemap.xml.
import { readFileSync } from 'node:fs';
import type { Express, Request } from 'express';
import { config } from '../config.ts';
import { one, rows } from '../db.ts';
import { getSettings } from './settings.ts';

export const LIVE = `s.status = 'published' AND s.deleted_at IS NULL AND EXISTS (SELECT 1 FROM service_categories c WHERE c.id = s.category_id AND c.is_active)`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const PAGES: Record<string, [title: string, description: string]> = {
  '/': ['Seva Connect | Home services in Macherla and Manikonda', 'Seva Connect sends trusted people for fan repair, plumbing, electrical work, cleaning, painting and home help. See the price, choose a time and book online.'],
  '/services': ['All home services and prices | Seva Connect', 'Repairs, cleaning, painting, appliance service and home help near you, with the price shown before you book.'],
  '/app': ['Get the Seva Connect app', 'Book home services and follow your bookings from your phone.'],
  '/contact': ['Contact us | Seva Connect', 'How to reach Seva Connect.'],
  '/terms': ['Terms and conditions | Seva Connect', 'The terms for booking a service with Seva Connect.'],
  '/refunds': ['Refunds and cancellations | Seva Connect', 'How cancelling and refunds work at Seva Connect.'],
  '/privacy': ['Privacy | Seva Connect', 'What Seva Connect stores about you and why.'],
  '/work': ['Seva Connect for providers | Get home service jobs near you', 'Electricians, plumbers, painters, cleaners and helpers: apply to Seva Connect, get jobs in your area and manage them from your phone.'],
  '/work/sign-up': ['Apply as a provider | Seva Connect', 'Join Seva Connect as a service provider with your mobile number.'],
};
const plain = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);
/** /work is served with a slash at the end, and that is the address search engines should keep. */
const canonical = (path: string) => `${config.SITE_URL}${path === '/work' ? '/work/' : path}`;

export function seoPage(file: string) {
  const html = readFileSync(file, 'utf8');
  return async (path: string) => {
    path = plain(path);
    let page = PAGES[path], image = '/share.png';
    const slug = /^\/services\/([a-z0-9-]+)$/.exec(path)?.[1];
    if (slug) {
      const s = await one(`SELECT coalesce(nullif(t.seo_title, ''), t.name) title, coalesce(nullif(t.seo_description, ''), t.short_description) description, s.thumbnail_url image FROM services s JOIN service_translations t ON t.service_id = s.id AND t.language = 'en' WHERE ${LIVE} AND s.slug = $1`, [slug]);
      if (s) { page = [`${s.title} | Seva Connect`, s.description ?? '']; image = s.image || image; }
    }
    if (!page) return { html: html.replace('</head>', '<meta name="robots" content="noindex" /></head>'), known: false };
    const [title, description] = page.map(esc) as [string, string], url = esc(canonical(path));
    let head = `<meta property="og:type" content="website" /><meta property="og:site_name" content="Seva Connect" /><meta property="og:title" content="${title}" /><meta property="og:description" content="${description}" /><meta name="twitter:card" content="summary_large_image" />`;
    if (config.SITE_URL) head += `<link rel="canonical" href="${url}" /><meta property="og:url" content="${url}" /><meta property="og:image" content="${esc(new URL(image, config.SITE_URL).href)}" />`;
    if (path === '/' && config.SITE_URL) {
      const { businessName, supportPhone, supportEmail } = await getSettings();
      const about = { '@context': 'https://schema.org', '@graph': [
        { '@type': 'WebSite', '@id': `${config.SITE_URL}/#site`, name: businessName, alternateName: ['SevaConnect', 'Sevaconnect'], url: `${config.SITE_URL}/` },
        { '@type': 'Organization', '@id': `${config.SITE_URL}/#org`, name: businessName, url: `${config.SITE_URL}/`, logo: `${config.SITE_URL}/icon-512.png`, areaServed: ['Macherla, Andhra Pradesh', 'Manikonda, Telangana'], ...(supportPhone ? { telephone: supportPhone } : {}), ...(supportEmail ? { email: supportEmail } : {}) },
      ] };
      head += `<script type="application/ld+json">${JSON.stringify(about).replace(/</g, '\\u003c')}</script>`;
    }
    return { known: true, html: html.replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`).replace(/(<meta name="description" content=")[^"]*"/, (_m, a: string) => `${a}${description}"`).replace('</head>', () => `${head}</head>`) };
  };
}

export function seoFiles(app: Express) {
  app.get('/robots.txt', (_q: Request, r) => {
    r.type('text/plain').send(config.APP_ENV === 'prod' && config.SITE_URL ? `User-agent: *\nDisallow: /admin\nDisallow: /api/\nAllow: /api/v1/public/\nDisallow: /book/\nDisallow: /bookings\nDisallow: /account\nDisallow: /pay/\n\nSitemap: ${config.SITE_URL}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
  });
  app.get('/sitemap.xml', async (_q, r) => {
    const services = await rows(`SELECT s.slug, to_char(s.updated_at, 'YYYY-MM-DD') changed FROM services s WHERE ${LIVE} ORDER BY s.slug`);
    const list = [...Object.keys(PAGES).map((p) => `<url><loc>${esc(canonical(p))}</loc></url>`), ...services.map((s) => `<url><loc>${esc(canonical(`/services/${s.slug}`))}</loc><lastmod>${s.changed}</lastmod></url>`)];
    r.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${list.join('\n')}\n</urlset>\n`);
  });
}
