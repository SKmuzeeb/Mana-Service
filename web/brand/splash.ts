import type { Plugin } from 'vite';
import { logoSvg } from '../src/components/logo-shapes';

const css = `
#splash{position:fixed;inset:0;z-index:100;display:grid;place-content:center;background:#fff;transition:opacity .25s}
#splash.gone{opacity:0;pointer-events:none}
.brand-loader{justify-items:center;text-align:center}
.brand-loader svg{display:block;width:min(240px,64vw);height:auto;overflow:visible}
.brand-loader p{margin:22px 0 0;padding:0 20px;font:500 17px/1.6 'Inter Variable','Noto Sans Telugu Variable','Noto Sans Devanagari Variable',system-ui,sans-serif;color:#174c2b}
.brand-loader i{position:relative;overflow:hidden;width:132px;height:3px;margin-top:20px;border-radius:3px;background:#eaf5ec}
.brand-loader i::after{content:'';position:absolute;inset:0;width:45%;border-radius:3px;background:#5bb61e;animation:brand-bar 1.2s ease-in-out infinite}
.brand-loader .logo-left,.brand-loader .logo-right{animation:brand-hop 1.2s ease-in-out infinite}
.brand-loader-in{animation:brand-in .2s .15s both}
@keyframes brand-bar{from{transform:translateX(-110%)}to{transform:translateX(330%)}}
@keyframes brand-hop{0%,100%{transform:none}50%{transform:translateY(-7px)}}
@keyframes brand-in{from{opacity:0}}
#splash p{display:none}
html:not(:lang(te)):not(:lang(hi)) #splash p:lang(en),html:lang(te) #splash p:lang(te),html:lang(hi) #splash p:lang(hi){display:block}
@media (prefers-reduced-motion:reduce){.brand-loader i::after,.brand-loader .logo-left,.brand-loader .logo-right{animation:none}}`;

/** Puts the logo and message in the page itself, so they show before any script has loaded. `lib/splash.ts` takes them away. */
export const splash = (base = '/'): Plugin => ({
  name: 'seva-splash',
  configResolved: (c) => { base = c.base; },
  transformIndexHtml: (html) => html
    .replace('</head>', `<script src="${base}boot.js"></script><style>${css}</style></head>`)
    .replace('<body>', `<body><div id="splash" class="brand-loader" role="status">${logoSvg('s-')}<p lang="en">We make your home happy</p><p lang="te">మీ ఇంటిని ఆనందంగా ఉంచుతాం</p><p lang="hi">हम आपके घर को खुशहाल बनाते हैं</p><i></i></div>`),
});
