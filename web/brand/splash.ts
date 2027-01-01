import type { Plugin } from 'vite';
import { logoSvg } from '../src/components/logo-shapes';

const css = `
#splash{position:fixed;inset:0;z-index:100;display:grid;place-content:center;background:#f1f7f3;transition:opacity .25s}
#splash.gone{opacity:0;pointer-events:none}
.brand-loader{justify-items:center;text-align:center}
.brand-loader svg{display:block;width:min(222px,60vw);height:auto;overflow:visible}
.brand-loader p{margin:22px 0 0;padding:0 20px;font:500 17px/1.6 'Plus Jakarta Sans Variable','Anek Telugu Variable','Anek Devanagari Variable',system-ui,sans-serif;color:#2f7a5a}
.brand-loader i{position:relative;overflow:hidden;width:132px;height:3px;margin-top:20px;border-radius:3px;background:#d3e3d9}
.brand-loader i::after{content:'';position:absolute;inset:0;width:45%;border-radius:3px;background:#ff9f1c;animation:brand-bar 1.2s ease-in-out infinite}
.brand-loader .logo-cone{animation:brand-on .5s linear both,brand-light 1.6s .6s ease-in-out infinite}
.brand-loader .logo-aa{animation:brand-aa .5s linear both}
.brand-loader-in{animation:brand-in .2s .15s both}
@keyframes brand-bar{from{transform:translateX(-110%)}to{transform:translateX(330%)}}
@keyframes brand-light{0%,100%{opacity:1}50%{opacity:.55}}
@keyframes brand-on{0%,18%{opacity:0}28%{opacity:.9}42%,52%{opacity:.1}62%{opacity:1}76%{opacity:.3}100%{opacity:1}}
@keyframes brand-aa{0%,18%{stroke:#1f4a37}28%{stroke:#ee8600}42%,52%{stroke:#1f4a37}62%{stroke:#ee8600}76%{stroke:#8a6a1e}100%{stroke:#ee8600}}
@keyframes brand-in{from{opacity:0}}
#splash p{display:none}
html:not(:lang(te)):not(:lang(hi)) #splash p:lang(en),html:lang(te) #splash p:lang(te),html:lang(hi) #splash p:lang(hi){display:block}
@media (prefers-reduced-motion:reduce){.brand-loader i::after,.brand-loader .logo-cone,.brand-loader .logo-aa{animation:none}}`;

/** Puts the logo and message in the page itself, so they show before any script has loaded. `lib/splash.ts` takes them away. */
export const splash = (base = '/'): Plugin => ({
  name: 'seva-splash',
  configResolved: (c) => { base = c.base; },
  transformIndexHtml: (html) => html
    .replace('</head>', `<script src="${base}boot.js"></script><style>${css}</style></head>`)
    .replace('<body>', `<body><div id="splash" class="brand-loader" role="status">${logoSvg()}<p lang="en">We make your home happy</p><p lang="te">మీ ఇంట్లో ఆనందం నింపుతాం</p><p lang="hi">हम आपके घर को खुशहाल बनाते हैं</p><i></i></div>`),
});
