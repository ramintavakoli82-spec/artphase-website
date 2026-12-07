import { readdir, readFile, stat } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { parse } from 'parse5';

const dist = 'dist';
const origin = 'https://artphase.ca';
const indexExclusions = new Set(['/offline.html', '/privacy/analytics-settings/']);
const mediaLimit = 1024 * 1024;
const files = (await readdir(dist, { recursive: true })).map((file) => file.split(sep).join('/'));
const fileSet = new Set(files);
const errors = [];
const pages = new Map();
const indexable = new Set();
const seenTitles = new Map();
const seenDescriptions = new Map();
const incoming = new Set();
let jsonLdCount = 0;
let linksChecked = 0;

function expect(condition, message) {
  if (!condition) errors.push(message);
}

function* nodes(node) {
  yield node;
  for (const child of node.childNodes ?? []) yield* nodes(child);
}

const attr = (node, name) => node?.attrs?.find((entry) => entry.name === name)?.value;
const text = (node) => [...nodes(node)].filter((item) => item.nodeName === '#text').map((item) => item.value).join('').trim();
const uniqueKey = (value) => value.replace(/\s+/g, ' ').trim().toLowerCase();
const noindex = (value) => /(?:^|[\s,])(?:noindex|none)(?:$|[\s,])/i.test(value ?? '');
const pagePath = (file) => '/' + file.replace(/(?:^|\/)index\.html$/, (match) => match.startsWith('/') ? '/' : '');

function singleValue(list, label, path) {
  expect(list.length === 1 && Boolean(list[0]?.trim()), `${path}: expected one nonempty ${label}`);
  return list[0] ?? '';
}

function unique(value, existing, label, path) {
  const key = uniqueKey(value);
  if (!key) return;
  expect(!existing.has(key), `${path}: duplicate ${label} from ${existing.get(key)}`);
  existing.set(key, path);
}

function checkJsonLd(script, path) {
  try {
    const root = JSON.parse(text(script));
    if (root?.['@context'] !== 'https://schema.org' || !Array.isArray(root['@graph']) || !root['@graph'].length) {
      throw new Error('expected a nonempty Schema.org graph');
    }
    const ids = new Set();
    for (const entity of root['@graph']) {
      if (!entity?.['@type']) throw new Error('graph entity is missing @type');
      if (entity['@id']) {
        if (ids.has(entity['@id'])) throw new Error(`duplicate JSON-LD entity ${entity['@id']}`);
        ids.add(entity['@id']);
      }
    }
    for (const entity of root['@graph']) {
      if (entity['@type'] === 'TechArticle') {
        if (!entity.headline || !entity.description || !Number.isFinite(Date.parse(entity.datePublished))
          || entity.mainEntityOfPage !== origin + path || !ids.has(entity.author?.['@id'])
          || !ids.has(entity.publisher?.['@id']) || (entity.video && !ids.has(entity.video['@id']))) {
          throw new Error('incomplete article metadata or unresolved article entity');
        }
      }
      if (entity['@type'] === 'VideoObject' && (!entity.name || !entity.thumbnailUrl || !entity.contentUrl
          || !Number.isFinite(Date.parse(entity.uploadDate)) || !/^PT(?=\d)(?:\d+H)?(?:\d+M)?(?:\d+(?:\.\d+)?S)?$/.test(entity.duration))) {
        throw new Error('incomplete VideoObject metadata');
      }
      if (entity['@type'] === 'BreadcrumbList') {
        const items = entity.itemListElement;
        if (!Array.isArray(items) || items.length < 2 || items.at(-1)?.item !== origin + path
          || items.some((item, index) => !item.name || item.position !== index + 1 || !item.item?.startsWith(origin + '/'))) {
          throw new Error('invalid breadcrumb hierarchy');
        }
      }
    }
    jsonLdCount++;
    return root['@graph'];
  } catch (error) {
    errors.push(`${path}: invalid JSON-LD (${error.message})`);
    return [];
  }
}

for (const file of files.filter((name) => name.endsWith('.html')).sort()) {
  const path = pagePath(file);
  const document = [...nodes(parse(await readFile(join(dist, file), 'utf8')))];
  const head = document.find((el) => el.tagName === 'head');
  const headNodes = [...nodes(head)];
  const meta = (key, name = 'name') => headNodes.filter((el) => el.tagName === 'meta'
    && attr(el, name)?.toLowerCase() === key).map((el) => attr(el, 'content'));
  const excluded = indexExclusions.has(path);
  expect(excluded === [...meta('robots'), ...meta('googlebot'), ...meta('bingbot')].some(noindex),
    `${path}: unexpected index directive`);

  const ids = new Set();
  for (const el of document) {
    const id = attr(el, 'id');
    if (!id) continue;
    expect(!ids.has(id), `${path}: duplicate HTML ID #${id}`);
    ids.add(id);
  }

  const links = document.filter((el) => el.tagName === 'a').map((el) => attr(el, 'href')).filter(Boolean);
  pages.set(path, { ids, links, file });
  const entities = headNodes.filter((el) => el.tagName === 'script' && attr(el, 'type') === 'application/ld+json')
    .flatMap((el) => checkJsonLd(el, path));
  if (excluded) continue;
  indexable.add(path);

  const title = singleValue(headNodes.filter((el) => el.tagName === 'title').map(text), 'title', path);
  const description = singleValue(meta('description'), 'meta description', path);
  unique(title, seenTitles, 'title', path);
  unique(description, seenDescriptions, 'meta description', path);
  const canonical = singleValue(headNodes.filter((el) => el.tagName === 'link'
    && attr(el, 'rel')?.toLowerCase() === 'canonical').map((el) => attr(el, 'href')), 'canonical', path);
  expect(canonical === origin + path, `${path}: unexpected canonical ${canonical}`);
  const ogUrl = singleValue(meta('og:url', 'property'), 'og:url', path);
  expect(ogUrl === canonical, `${path}: Open Graph URL differs from canonical`);
  for (const property of ['og:type', 'og:title', 'og:description', 'og:image', 'og:image:alt', 'og:site_name']) {
    singleValue(meta(property, 'property'), property, path);
  }
  const image = meta('og:image', 'property')[0];
  const imageUrl = URL.canParse(image) ? new URL(image) : null;
  expect(imageUrl?.origin === origin && fileSet.has(imageUrl.pathname.slice(1)), `${path}: missing local Open Graph image ${image}`);
  if (path.startsWith('/engineering-notes/') && path !== '/engineering-notes/') {
    expect(entities.filter((entity) => entity['@type'] === 'TechArticle').length === 1, `${path}: missing note article metadata`);
    expect(document.some((el) => el.tagName === 'a' && attr(el, 'rel') === 'author'), `${path}: missing visible author link`);
  }
}

for (const path of indexExclusions) expect(pages.has(path), `${path}: expected excluded page was not built`);

for (const [path, { links }] of pages) {
  for (const href of new Set(links)) {
    try {
      const url = new URL(href, origin + path);
      if (url.origin !== origin) continue;
      linksChecked++;
      const target = decodeURIComponent(url.pathname);
      const found = pages.get(target);
      if (found) {
        if (path !== target && indexable.has(path)) incoming.add(target);
        if (url.hash) expect(found.ids.has(decodeURIComponent(url.hash.slice(1))), `${path}: broken fragment ${href}`);
      } else {
        expect(!pages.has(`${target}/`) && fileSet.has(target.slice(1)) && !target.endsWith('/index.html'), `${path}: internal link should resolve directly: ${href}`);
      }
    } catch (error) {
      errors.push(`${path}: invalid link ${href} (${error.message})`);
    }
  }
}

for (const path of indexable) {
  expect(path === '/' || incoming.has(path), `${path}: no crawlable incoming link from another indexable page`);
}

const sitemap = await readFile(join(dist, 'sitemap.xml'), 'utf8');
// Validate the deliberately small XML subset emitted by this project's endpoint.
const sitemapBody = sitemap.match(/^<\?xml version="1\.0" encoding="UTF-8"\?>\s*<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">([\s\S]*?)<\/urlset>\s*$/)?.[1];
expect(sitemapBody !== undefined, 'sitemap.xml: missing XML declaration or invalid urlset');
const sitemapUrls = new Set();
if (sitemapBody !== undefined) {
  const urlEntry = /<url>\s*<loc>([^<]+)<\/loc>\s*<\/url>/g;
  expect(!sitemapBody.replace(urlEntry, '').trim(), 'sitemap.xml: invalid URL entry syntax');
  for (const [, loc] of sitemapBody.matchAll(urlEntry)) {
    const url = URL.canParse(loc) ? new URL(loc) : null;
    expect(url?.origin === origin && url.href === loc && !url.search && !url.hash, `sitemap.xml: invalid URL ${loc}`);
    expect(!sitemapUrls.has(loc), `sitemap.xml: duplicate URL ${loc}`);
    expect(url && indexable.has(url.pathname), `sitemap.xml: unexpected URL ${loc}`);
    sitemapUrls.add(loc);
  }
}
for (const path of indexable) expect(sitemapUrls.has(origin + path), `sitemap.xml: missing ${path}`);

const robots = await readFile(join(dist, 'robots.txt'), 'utf8');
expect(robots.replace(/\r\n/g, '\n').trim() === `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml`,
  'robots.txt: unexpected crawl policy or sitemap directive');

let warningCount = 0;
for (const file of files.filter((name) => /\.(avif|gif|jpe?g|mp4|png|svg|webm|webp)$/i.test(name))) {
  const { size } = await stat(join(dist, file));
  if (size > mediaLimit) {
    warningCount++;
    console.warn(`Media warning: ${file} (${(size / mediaLimit).toFixed(2)} MiB exceeds 1 MiB)`);
  }
}

if (errors.length) {
  console.error(errors.map((message) => `SEO error: ${message}`).join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Verified ${indexable.size} indexable URLs, ${sitemapUrls.size} sitemap entries, ${jsonLdCount} JSON-LD graphs, ${linksChecked} internal links, and robots.txt. Media warnings: ${warningCount}.`);
}
