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
  'index.html', 'about.html', '404.html', 'resources.html',
  'styles.css', 'tokens.css', 'favicon.svg', '_redirects',
  'assets', 's',
];
const MANIFEST = 'resources.json';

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

// ---- 4. resources hub + cross-promo (driven by resources.json) ----
// Renders one list entry linking to a resource's /s/<slug> landing page.
const renderResource = (r) => `          <li>
            <a class="entry" href="/s/${r.slug}">
              <span>
                <span class="entry__date">PDF guide</span>
                <h2 class="entry__title">${esc(r.title)}</h2>${r.dek ? `\n                <p class="entry__dek">${esc(r.dek)}</p>` : ''}
              </span>
              <span class="entry__arrow" aria-hidden="true">&rarr;</span>
            </a>
          </li>`;

try {
  if (!existsSync(MANIFEST)) throw new Error(`${MANIFEST} not found`);
  const all = JSON.parse(await readFile(MANIFEST, 'utf8'));
  const listed = all.filter((r) => r && r.listed && r.slug && r.title);

  // 4a. Hub page: list every listed resource.
  const hubPath = `${OUT}/resources.html`;
  if (existsSync(hubPath)) {
    let hub = await readFile(hubPath, 'utf8');
    const re = /<!-- RESOURCES:START[\s\S]*?<!-- RESOURCES:END -->/;
    if (re.test(hub)) {
      const rows = listed.map(renderResource).join('\n');
      hub = hub.replace(re, `<!-- RESOURCES:START (auto-generated from resources.json) -->\n${rows}\n          <!-- RESOURCES:END -->`);
      await writeFile(hubPath, hub);
      console.log(`[build] Resources hub: listed ${listed.length} resource(s).`);
    } else {
      console.warn('[build] RESOURCES markers not found in resources.html — left unchanged.');
    }
  }

  // 4b. Cross-promo: on each listed resource page, show the OTHER listed resources.
  for (const r of listed) {
    const pagePath = `${OUT}/s/${r.slug}.html`;
    if (!existsSync(pagePath)) continue;
    let page = await readFile(pagePath, 'utf8');
    const re = /<!-- MORE-SECTION:START[\s\S]*?<!-- MORE-SECTION:END -->/;
    if (!re.test(page)) continue;
    const others = listed.filter((o) => o.slug !== r.slug);
    const section = others.length === 0 ? '' : `
    <section class="section">
      <div class="wrap">
        <p class="section__label">More free resources</p>
        <ul class="index">
${others.map(renderResource).join('\n')}
        </ul>
        <a class="index__more" href="/resources">All resources &rarr;</a>
      </div>
    </section>`;
    page = page.replace(re, `<!-- MORE-SECTION:START (auto-generated from resources.json) -->${section}
    <!-- MORE-SECTION:END -->`);
    await writeFile(pagePath, page);
  }
  console.log('[build] Cross-promo injected on resource pages.');
} catch (e) {
  console.warn(`[build] Resources generation skipped: ${e.message}`);
}

console.log('[build] done.');
