# Ramin Tavakoli — Engineering Notes

Version 0.1 of a personal engineering knowledge base built with Astro, TypeScript and MDX.

## 1. Run the site locally

Open a terminal in the `Website develop` folder, then run:

```powershell
pnpm install
pnpm dev
```

Open `http://localhost:4321` in your browser.

## 2. Stop the site

Click the terminal and press `Ctrl+C`.

## 3. Add a new Engineering Note

Copy the sample file in `src/content/engineering-notes/`, rename it with a short URL-friendly name, and change its frontmatter and content. For example, `motor-starting-voltage-drop.mdx` becomes `/engineering-notes/motor-starting-voltage-drop`.

Use the [Engineering Note publishing checklist](#engineering-note-seo-and-geo-publishing-guide) before requesting production approval.

## 4. Add an image

Put the file in `public/images/engineering-notes/your-article-name/`. Then use:

```mdx
<Figure number="1" src="/images/engineering-notes/your-article-name/diagram.png" alt="Description of the diagram" caption="Your figure caption." />
```

Omit `src` to display a labelled placeholder while an illustration is being prepared.

## 5. Add a table

Use the reusable `EngineeringTable` component. Copy the example in the sample article and replace its caption, headings and cells. Tables scroll horizontally on small screens.

## 6. Add an equation

Inline equation: `$I = V/Z$`. Display equation:

```mdx
<EquationBlock label="1">
$$ P = \sqrt{3} V I \cos\phi $$
</EquationBlock>
```

## 7. Change the homepage text

Edit `src/config/site.ts` for the title, tagline and introduction. Edit `src/pages/index.astro` for section-specific wording.

## 8. Change navigation

Edit the `navigation` list in `src/config/site.ts`. Future sections such as Tools, Calculators, Resources, Downloads, Projects and Contact can be added there when their pages are ready.

## 9. Build the production version

```powershell
pnpm build
```

The finished static website is written to `dist/`.

## 10. Add a future domain

Enter the full domain (for example, `https://example.com`) in the `domain` field in `src/config/site.ts`. Also add the same value as `site` in `astro.config.mjs` so sitemap and canonical URLs use it.

## Main folders

- `src/content/engineering-notes/` — article files
- `src/components/` — reusable technical-document components
- `src/layouts/` — shared page and article layouts
- `src/pages/` — website routes
- `src/config/site.ts` — site identity, navigation and future domain
- `public/images/engineering-notes/` — article images and diagrams
- `public/downloads/` — future downloadable files

## Privacy-friendly analytics

The site uses Umami Cloud for anonymous, aggregate analytics. The integration is
centralized in `src/layouts/BaseLayout.astro`, and the public Website ID and
tracker settings live in `src/config/site.ts`.

The tracker automatically records all normal page views, including direct
traffic, search traffic, referrals and visits with or without UTM parameters.
It is restricted to `artphase.ca` and `www.artphase.ca`, respects the browser's
Do Not Track setting, and therefore does not collect local development visits.

The Umami Website ID is public by design. Never add an Umami password or API key
to the repository.

### Exclude your own visits

Open this URL on every personal browser and device:

`https://artphase.ca/privacy/analytics-settings`

Select **Do not count my visits**. This uses Umami's official browser exclusion
setting:

```js
localStorage.setItem('umami.disabled', '1');
```

The setting is per browser and may be removed if site data is cleared. The same
page can re-enable tracking when needed.

### LinkedIn UTM convention

Use lowercase values and identify different posts with `utm_content`:

```text
utm_source=linkedin
utm_medium=social
utm_campaign=passive-harmonic-filter
utm_content=post-01
```

## Progressive Web App

ARTPHASE includes a standards-based web app manifest, Android maskable icons,
an Apple touch icon and a small service worker. The service worker uses the
network for every page navigation and shows `public/offline.html` only when the
network is unavailable. Engineering article HTML is not stored in the runtime
cache, which prevents stale article versions from being served after updates.

The asset cache is network-first and is replaced when `CACHE_VERSION` changes in
`public/sw.js`. Increase that version when making a breaking change to the
service worker or its precached files.

## Engineering Note SEO and GEO publishing guide

Before publishing:

- Identify the engineering question and answer it early in ordinary HTML. Keep results next to their units, equipment scope, assumptions, and operating limits. Retain MathML equations and at least one readable worked example for interactive tools.
- Write a distinct title and description. `seoTitle` and `seoDescription` may override the public heading and listing description. The article template supplies the site suffix, canonical, social tags, author and publisher, and article schema. Use a representative social image, informative alt text, and accurate dimensions when available.
- Verify the displayed author, primary manufacturer or standards references, edition or revision, and specific page or section. Record only verified publication and significant modification dates. Investigate external access failures manually before replacing a reference.
- Link from an existing note, topic, or tool where the relationship is useful. Use descriptive link text, the final trailing-slash canonical, and stable fragment IDs. Keep headings in order, identify row and column headers, and give scrollable engineering tables an accessible caption.
- Preserve animation originals. Verify any delivery derivative against the approved source for frames, timing, dimensions, labels, and color. Use a static visual explanation with playback controls and respect reduced motion. The SEO verifier warns on built image and video files over **1 MiB**, including deliberately retained originals and on-demand assets. Review each warning in context.
- Use `video` frontmatter only for a visible video with a verified first-publication date, duration, representative thumbnail, and stable video URL. Confirm the JSON-LD matches the page. An embedded article video and a dedicated watch page have different search eligibility.
- Run `npm run build`, `npm run check`, `npm run verify:seo`, and the relevant engineering verifiers. Inspect raw HTML and test 320 px, 375 px, 768 px, and desktop layouts. Test calculator interaction and compare engineering equations, table values, units, and bounds with the approved source.
- Published non-draft notes enter `/sitemap.xml` automatically. Update the explicit standalone page list in `src/pages/sitemap.xml.ts` when a public indexable route is introduced, then run the parity check. Keep `robots.txt` consistent with the approved search crawler policy. Treat search crawl and AI training permissions as separate decisions.
- After approved deployment, verify the canonical page, assets, sitemap, and robots.txt over production HTTP. Inspect eligible structured data in Google’s Rich Results Test. A Search Console indexing request is optional. Discovery, indexing, display, and AI references are separate outcomes.
