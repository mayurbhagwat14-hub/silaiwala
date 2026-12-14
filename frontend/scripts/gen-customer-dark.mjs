/**
 * Generates src/shared/styles/customerDark.css — the customer app's dark theme.
 *
 * Scans the customer-facing source for Tailwind colour utilities (bg-*, text-*, border-*,
 * ring-*, divide-*, from/via/to-*, fill/stroke-*) and writes a dark equivalent for each light
 * one, scoped to `html.customer-dark` (toggled by useApplyPartnerTheme('customer', 'customer-dark')).
 * Strong brand colours (purple buttons, gradients, badges) are left as they are.
 *
 * Re-run after adding screens or colours:   node scripts/gen-customer-dark.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(SRC, 'shared/styles/customerDark.css');
const SCOPE = 'html.customer-dark';
// Partner/admin apps have their own theme (or none); everything else can render under /user
const SKIP_DIRS = ['modules/admin', 'modules/tailor', 'modules/delivery', 'modules/measurement-executive', 'modules/landing'];

/* ---------- colour maths ---------- */
const oklchToRgb = (L, C, h) => {
    const a = C * Math.cos((h * Math.PI) / 180);
    const b = C * Math.sin((h * Math.PI) / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const lin = [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    return lin.map((v) => {
        const c = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055;
        return Math.round(Math.min(1, Math.max(0, c)) * 255);
    });
};
const rgbToOklch = ([r, g, b]) => {
    const lin = [r, g, b].map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const l = Math.cbrt(0.4122214708 * lin[0] + 0.5363325363 * lin[1] + 0.0514459929 * lin[2]);
    const m = Math.cbrt(0.2119034982 * lin[0] + 0.6806995451 * lin[1] + 0.1073969566 * lin[2]);
    const s = Math.cbrt(0.0883024619 * lin[0] + 0.2817188376 * lin[1] + 0.6299787005 * lin[2]);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { L, C: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
};
const hexToRgb = (hex) => {
    let h = hex.replace('#', '');
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const rgba = ([r, g, b], a = 1) => (a >= 1 ? `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}` : `rgba(${r},${g},${b},${+a.toFixed(2)})`);

/* ---------- palette: Tailwind defaults + this app's @theme overrides ---------- */
const palette = { white: { L: 1, C: 0, h: 0 }, black: { L: 0, C: 0, h: 0 } };
const themeCss = fs.readFileSync(path.join(ROOT, 'node_modules/tailwindcss/theme.css'), 'utf8');
for (const [, name, L, C, h] of themeCss.matchAll(/--color-([a-z]+-\d+):\s*oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)\)/g)) {
    palette[name] = { L: +L / 100, C: +C, h: +h };
}
const appCss = fs.readFileSync(path.join(SRC, 'index.css'), 'utf8');
for (const [, name, hex] of appCss.matchAll(/--color-([a-z]+(?:-[a-z0-9]+)*):\s*(#[0-9a-fA-F]{3,8})\s*;/g)) {
    palette[name] = rgbToOklch(hexToRgb(hex));
}

const colorOf = (raw) => {
    const arb = raw.match(/^\[(#[0-9a-fA-F]{3,8})\]$/);
    if (arb) {
        const rgb = hexToRgb(arb[1]);
        return rgb ? rgbToOklch(rgb) : null;
    }
    return palette[raw] || null;
};

/* ---------- dark palette ---------- */
const D = {
    page: '#121016',
    surface: [28, 24, 34], // #1C1822  cards / white
    raised: [38, 32, 46], // #26202E  gray-100/200 chips
    raised2: [58, 51, 66], // #3A3342  gray-300
    tint: [34, 27, 41], // #221B29  barely-purple surfaces
    tintPurple: [46, 35, 56], // #2E2338  lavender chips
    tintPurple2: [58, 44, 71], // #3A2C47
    ink: '#F1ECF5',
    inkSoft: '#C9BFD2',
    inkMuted: '#9A8FA6',
    inkFaint: '#5A5163',
    brandText: '#C792E0',
    border: '#2F2838',
};
// Greys, slates and barely-tinted lavenders all count as neutral
const isNeutral = (c) => c.C < 0.012 || (c.C < 0.025 && c.h >= 250 && c.h <= 345) || (c.C < 0.05 && c.h >= 240 && c.h <= 275);
const isPurple = (c) => !isNeutral(c) && c.h >= 280 && c.h <= 345;
const hueTint = (c, alpha) => rgba(oklchToRgb(0.66, 0.17, c.h), alpha);
const hueText = (c) => rgba(oklchToRgb(0.8, Math.min(Math.max(c.C, 0.08), 0.14), c.h));

/** Returns { prop: value } for a light colour, or null to leave it alone */
const mapBg = (c, a) => {
    if (a < 0.5 && c.L > 0.95 && isNeutral(c)) return null; // white glass on coloured cards
    const solid = (rgb) => rgba(rgb, a);
    if (isNeutral(c)) {
        if (c.L >= 0.975) return solid(D.surface);
        if (c.L >= 0.9) return solid(D.raised);
        if (c.L >= 0.8) return solid(D.raised2);
        return null;
    }
    if (isPurple(c)) {
        if (c.L >= 0.97) return solid(D.tint);
        if (c.L >= 0.88) return solid(D.tintPurple);
        if (c.L >= 0.8) return solid(D.tintPurple2);
        return null;
    }
    // Pale status tints (green-50, red-100 …) → translucent tint; strong accents stay
    if (c.L >= 0.88 && c.C < 0.09) return hueTint(c, 0.15 * Math.min(1, a + 0.2));
    return null;
};
const mapText = (c, a) => {
    const out = (hex) => (a < 1 ? rgba(hexToRgb(hex), a) : hex);
    if (c.L === 1 && c.C === 0) return null; // text-white
    // Near-black ink, even when tinted (#1E1529, #25103E …)
    if (c.L < 0.34) return out(D.ink);
    if (c.L < 0.5 && c.C < 0.08) return out(D.inkSoft);
    if (isNeutral(c) || (c.C < 0.07 && c.L < 0.8)) { // greys and greyish lavenders (#6F6279, #A79BB2)
        if (c.L < 0.45) return out(D.ink);
        if (c.L < 0.62) return out(D.inkSoft);
        if (c.L < 0.9) return out(D.inkMuted);
        return out(D.inkFaint); // gray-200 icons / placeholders
    }
    if (isPurple(c)) return c.L < 0.72 ? out(D.brandText) : null;
    if (c.L < 0.75) return a < 1 ? rgba(hexToRgb(hueText(c)), a) : hueText(c);
    return null;
};
const mapBorder = (c, a) => {
    if (c.L === 1 && c.C === 0) return a >= 0.6 ? rgba(D.surface, 1) : null; // white cut-out rings
    if (c.L < 0.78) return null;
    if (isNeutral(c) || isPurple(c)) return D.border;
    return hueTint(c, 0.28);
};
const GRADIENT = { from: rgba([42, 33, 51]), via: rgba([36, 29, 43]), to: rgba(D.surface) };
const mapGradient = (kind) => (c, a) => {
    if (c.L < 0.88) return null;
    if (isNeutral(c) || isPurple(c)) return a < 1 ? rgba(hexToRgb(GRADIENT[kind]), a) : GRADIENT[kind];
    return hueTint(c, 0.15);
};

const UTILS = [
    // [prefix regex, css property, mapper]
    [/^bg$/, 'background-color', mapBg],
    [/^text$/, 'color', mapText],
    [/^(fill)$/, 'fill', (c, a) => mapText(c, a)],
    [/^(stroke)$/, 'stroke', (c, a) => mapText(c, a)],
    [/^border$/, 'border-color', mapBorder],
    [/^border-t$/, 'border-top-color', mapBorder],
    [/^border-b$/, 'border-bottom-color', mapBorder],
    [/^border-l$/, 'border-left-color', mapBorder],
    [/^border-r$/, 'border-right-color', mapBorder],
    [/^border-x$/, 'border-inline-color', mapBorder],
    [/^border-y$/, 'border-block-color', mapBorder],
    [/^outline$/, 'outline-color', mapBorder],
    [/^ring$/, '--tw-ring-color', mapBorder],
    [/^divide$/, 'border-color', mapBorder, ' > :not(:last-child)'],
    [/^from$/, '--tw-gradient-from', mapGradient('from')],
    [/^via$/, '--tw-gradient-via', mapGradient('via')],
    [/^to$/, '--tw-gradient-to', mapGradient('to')],
];

const VARIANTS = {
    hover: (sel) => `${sel}:hover`,
    focus: (sel) => `${sel}:focus`,
    active: (sel) => `${sel}:active`,
    disabled: (sel) => `${sel}:disabled`,
    'focus-within': (sel) => `${sel}:focus-within`,
    'focus-visible': (sel) => `${sel}:focus-visible`,
    'group-hover': (sel) => `.group:hover ${sel}`,
    placeholder: (sel) => `${sel}::placeholder`,
};

const esc = (cls) => cls.replace(/[^a-zA-Z0-9_-]/g, (ch) => `\\${ch}`);

/* ---------- collect class tokens ---------- */
const files = [];
const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        const rel = path.relative(SRC, p).replace(/\\/g, '/');
        if (e.isDirectory()) {
            if (!SKIP_DIRS.some((d) => rel === d || rel.startsWith(`${d}/`))) walk(p);
        } else if (/\.(jsx?|tsx?)$/.test(e.name)) files.push(p);
    }
};
walk(SRC);

const tokens = new Set();
for (const f of files) {
    for (const t of fs.readFileSync(f, 'utf8').split(/[\s"'`{}$,;<>()?]+/)) {
        if (t && t.length < 80 && /(?:^|:)(bg|text|border|outline|ring|divide|from|via|to|fill|stroke)-/.test(t)) tokens.add(t);
    }
}

/* ---------- build rules ---------- */
const rules = new Map(); // "prop: value" -> Set(selectors)
for (const tok of [...tokens].sort()) {
    if (tok.includes('!')) continue;
    const parts = tok.split(/:(?![^[]*\])/);
    const util = parts.pop();
    const variants = parts;
    if (variants.some((v) => !VARIANTS[v])) continue; // md:, sm:, dark:, peer-* … not themed

    const m = util.match(/^(bg|text|fill|stroke|outline|ring|divide|from|via|to|border(?:-[tblrxy])?)-(.+)$/);
    if (!m) continue;
    let [, kind, rest] = m;
    let alpha = 1;
    const am = rest.match(/^(.*?)\/(\d{1,3}|\[[\d.]+%?\])$/);
    if (am) {
        rest = am[1];
        const raw = am[2].replace(/[[\]]/g, '');
        alpha = raw.endsWith('%') ? parseFloat(raw) / 100 : raw.includes('.') ? parseFloat(raw) : parseInt(raw, 10) / 100;
    }
    const color = colorOf(rest);
    if (!color) continue;
    const spec = UTILS.find(([re]) => re.test(kind));
    if (!spec) continue;
    const [, prop, mapper, suffix = ''] = spec;
    const value = mapper(color, alpha);
    if (!value) continue;

    let sel = `.${esc(tok)}`;
    // Apply pseudo variants inner-first (hover:placeholder: is not used here)
    for (const v of [...variants].reverse()) sel = VARIANTS[v](sel);
    sel = `${SCOPE} ${sel}${suffix}`;
    const key = `${prop}: ${value};`;
    if (!rules.has(key)) rules.set(key, new Set());
    rules.get(key).add(sel);
}

/* ---------- write ---------- */
let css = `/*
 * Customer app dark theme. GENERATED by scripts/gen-customer-dark.mjs — do not edit by hand;
 * re-run the script after adding screens or colours. Active only while <html> has the
 * "customer-dark" class (see shared/utils/partnerTheme.js, useApplyPartnerTheme('customer', 'customer-dark')).
 */
${SCOPE} { color-scheme: dark; }
${SCOPE} body { background-color: ${D.page}; color: ${D.ink}; }
${SCOPE} input, ${SCOPE} textarea, ${SCOPE} select { color: ${D.ink}; }
${SCOPE} input::placeholder, ${SCOPE} textarea::placeholder { color: #7D7289; }
${SCOPE} [class*="shadow-"] { --tw-shadow-color: rgba(0,0,0,.45); }
/* Photos, maps and videos keep their real colours */
${SCOPE} img, ${SCOPE} video, ${SCOPE} .gm-style { color-scheme: light; }
/* Switch knobs and anything marked keep-light stay white */
${SCOPE} [role="switch"] > span.bg-white, ${SCOPE} .keep-light { background-color: #fff !important; }

`;
for (const [decl, sels] of rules) {
    css += `${[...sels].join(',\n')} {\n  ${decl}\n}\n\n`;
}
fs.writeFileSync(OUT, css);
console.log(`customerDark.css: ${rules.size} rules, ${[...rules.values()].reduce((n, s) => n + s.size, 0)} selectors from ${files.length} files`);
