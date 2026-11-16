# badrina.com

Personal site for Eddy Badrina — writer-operator home for *Hustle and Flow*.
Static HTML/CSS with a small build step that pulls the latest Substack posts.

## Structure

```
index.html            Homepage (Recent writing is auto-generated at build)
about.html            Executive background + bio
404.html              Not-found page
resources.html        /resources hub (list auto-generated from resources.json)
resources.json        Manifest of resources (drives the hub + cross-promo)
s/sabbatical-resource.html   /s/sabbatical-resource landing page
s/father-son-text-guide.html /s/father-son-text-guide landing page (The Daily Text)
s/rice-trees-and-people.html  /s/rice-trees-and-people family biography (unlisted, noindex)
s/family-tree.html           /s/family-tree interactive family tree (unlisted, noindex)
styles.css, tokens.css       Design system (Newsprint theme + brand palette)
favicon.svg           Brand "eb" bug
assets/               Headshot, PDFs, brand logo/bug SVGs
_redirects            Netlify redirects (canonical host, legacy paths)
scripts/build.mjs     Build: copies site to dist/ and injects latest Substack posts
netlify.toml          Netlify build config
.github/workflows/refresh.yml   Daily scheduled rebuild trigger
```

## How "Recent writing" stays current

`scripts/build.mjs` fetches `https://ebadrina.substack.com/feed`, takes the newest 3
posts, and injects them into the `<!-- WRITING:START -->`…`<!-- WRITING:END -->`
region of `index.html`. The hard-coded entries in that region are a fallback used
only if the feed is unreachable (a bad fetch never breaks the deploy).

The homepage refreshes automatically two ways:
1. **On every git push** — Netlify runs the build.
2. **Daily** — a GitHub Actions cron pings a Netlify build hook, so new posts appear
   within a day even with no code changes.

## Resources (the `/resources` hub + cross-promo)

`resources.json` is the single source of truth for free resources. At build time
`scripts/build.mjs`:
- generates the list on `/resources` (between `<!-- RESOURCES:START/END -->`), and
- injects a "More free resources" block into each resource page (between
  `<!-- MORE-SECTION:START/END -->`), showing the *other* listed resources.

**To add a resource:** add its `s/<slug>.html` landing page (copy an existing one),
drop the PDF in `assets/`, and add one `{ "slug", "title", "dek", "listed": true }`
entry to `resources.json`. The hub and every cross-promo update themselves on build.
Set `"listed": false` (or omit the entry) to keep a page out of all listings — that's
how the family pages stay unlisted.

## Local build

```
node scripts/build.mjs   # writes dist/
```

Then open `dist/index.html` (or serve the folder) to preview.

## Deploy

Connected to Netlify via Git. Pushing to the default branch triggers a build and deploy.
