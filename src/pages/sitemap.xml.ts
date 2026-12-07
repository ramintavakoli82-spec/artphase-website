import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

const siteUrl = 'https://artphase.ca';

const publicPagePaths = [
  '/',
  '/about/',
  '/calculations/',
  '/calculations/ac-power/',
  '/calculations/motor-current/',
  '/calculations/ohms-law/',
  '/calculations/power-factor-correction/',
  '/calculations/transformer-current/',
  '/calculations/unit-converter/',
  '/contact/',
  '/engineering-notes/',
  '/privacy/',
  '/topics/',
] as const;

const escapeXml = (value: string) => value
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&apos;');

export const GET: APIRoute = async () => {
  const notes = await getCollection('notes', ({ data }) => !data.draft);
  const notePaths = notes.map(({ id }) => `/engineering-notes/${id}/`);
  const urls = [...publicPagePaths, ...notePaths]
    .map((path) => new URL(path, siteUrl).href)
    .sort((a, b) => a.localeCompare(b));

  const entries = urls
    .map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`)
    .join('\n');

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entries,
    '</urlset>',
    '',
  ].join('\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
