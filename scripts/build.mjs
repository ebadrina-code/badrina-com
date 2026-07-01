// Build step for badrina.com
// 1. Copies the static site into dist/
// 2. Fetches the latest posts from the Substack RSS feed
// 3. Injects the newest COUNT posts into the "Recent writing" section of index.html
//
// If the feed is unreachable, the hard-coded fallback entries in index.html are kept,
// so a bad fetch can never break the deploy.

import { readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const OUT = 'dist';
const FEED = 'https://ebadrina.substack.com/feed';
const COUNT = 3;
const STATIC = [
  'index.html', 'about.html', '404.html',
  'styles.css', 'tokens.css', 'favicon.svg', '_redirects',
  'assets', 's',
];

// ---- helpers ----
const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)))
  .replace(/&nbsp;/g, ' ').replace(/&hellip;/g, '…')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&amp;/g, '&')
  .trim();

const tag = (block, name) => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`));
  return m ? decode(m[1]) : '';
};

const esc = (s) => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const monthYear = (d) => {
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? '' : dt.toLocaleString('en-US', { month: 'long', year: 'numeric' });
};

const dek = (desc) => {
  const text = desc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length > 150 ? `${text.slice(0, 147).trimEnd()}…` : text;
};

// ---- 1. reset dist and copy static files ----
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
for (const f of STATIC) {
  if (existsSync(f)) await cp(f, `${OUT}/${f}`, { recursive: true });
}

// ---- 2. fetch + parse the feed ----
let entriesHtml = null;
try {
  const res = await fetch(FEED, { headers: { 'User-Agent': 'badrina.com build (+https://badrina.com)' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]).slice(0, COUNT);
  if (items.length === 0) throw new Error('no <item> entries found');

  entriesHtml = items.map((it) => {
    // Substack titles are prefixed like "July 2026 - ..."; drop it since the date shows separately.
    const title = tag(it, 'title').replace(/^[A-Za-z]+\s+\d{4}\s*[-–—:]\s*/, '');
    const link = tag(it, 'link');
    const date = monthYear(tag(it, 'pubDate'));
    const d = dek(tag(it, 'description'));
    if (!title || !link) return '';
    return `          <li>
            <a class="entry" href="${esc(link)}" target="_blank" rel="noopener">
              <span>
                <span class="entry__date">${esc(date)}</span>
                <h2 class="entry__title">${esc(title)}</h2>${d ? `\n                <p class="entry__dek">${esc(d)}</p>` : ''}
              </span>
              <span class="entry__arrow" aria-hidden="true">&rarr;</span>
            </a>
          </li>`;
  }).filter(Boolean).join('\n');

  if (!entriesHtml) throw new Error('no usable items after parsing');
} catch (e) {
  console.warn(`[build] Substack fetch failed — keeping fallback entries: ${e.message}`);
}

// ---- 3. inject into dist/index.html between the markers ----
if (entriesHtml) {
  const path = `${OUT}/index.html`;
  let html = await readFile(path, 'utf8');
  const re = /<!-- WRITING:START[\s\S]*?<!-- WRITING:END -->/;
  if (re.test(html)) {
    html = html.replace(re, `<!-- WRITING:START (auto-generated from Substack RSS) -->\n${entriesHtml}\n          <!-- WRITING:END -->`);
    await writeFile(path, html);
    console.log(`[build] Injected ${COUNT} latest posts from Substack.`);
  } else {
    console.warn('[build] WRITING markers not found in index.html — left unchanged.');
  }
}

console.log('[build] done.');
