import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const paths = {
  article: join(root, 'src/content/engineering-notes/how-passive-harmonic-filters-work.mdx'),
  component: join(root, 'src/components/PassiveHarmonicFilterCalculator.astro'),
  page: join(root, 'dist/engineering-notes/how-passive-harmonic-filters-work/index.html'),
  listing: join(root, 'dist/engineering-notes/index.html'),
  sitemap: join(root, 'dist/sitemap.xml'),
  rss: join(root, 'dist/rss.xml'),
  sourceVideo: join(root, 'public/images/engineering-notes/how-passive-harmonic-filters-work.mp4'),
  builtVideo: join(root, 'dist/images/engineering-notes/how-passive-harmonic-filters-work.mp4'),
  poster: join(root, 'public/images/engineering-notes/how-passive-harmonic-filters-work-poster.png'),
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function nearlyEqual(actual, expected, tolerance = 5e-10) {
  return Math.abs(actual - expected) <= tolerance;
}

function calculate({ fundamental, harmonic, capacitanceMicroF, l1MilliH, l2MilliH }) {
  for (const value of [fundamental, harmonic, capacitanceMicroF, l1MilliH, l2MilliH]) {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError('Inputs must be finite and positive');
  }
  if (!Number.isInteger(harmonic)) throw new RangeError('Harmonic order must be an integer');
  const target = fundamental * harmonic;
  const capacitance = capacitanceMicroF * 1e-6;
  const l1 = l1MilliH * 1e-3;
  const l2 = l2MilliH * 1e-3;
  const l3 = 1 / ((2 * Math.PI * target) ** 2 * capacitance);
  const xl = (frequency, inductance) => 2 * Math.PI * frequency * inductance;
  const xc = frequency => 1 / (2 * Math.PI * frequency * capacitance);
  const shunt = frequency => Math.abs(xl(frequency, l3) - xc(frequency));
  return { target, l1, l2, l3, xl, xc, shunt };
}

const defaults = { fundamental: 60, harmonic: 5, capacitanceMicroF: 100, l1MilliH: .5, l2MilliH: .25 };
const result = calculate(defaults);
assert(result.target === 300, 'Default target frequency mismatch');
assert(nearlyEqual(result.l3 * 1e3, 2.8144773233982717), 'Default L3 mismatch');
assert(nearlyEqual(result.xl(60, result.l1), .1884955592153876), 'L1 at 60 Hz mismatch');
assert(nearlyEqual(result.xl(300, result.l1), .9424777960769379), 'L1 at 300 Hz mismatch');
assert(nearlyEqual(result.xl(60, result.l2), .0942477796076938), 'L2 at 60 Hz mismatch');
assert(nearlyEqual(result.xl(300, result.l2), .47123889803846897), 'L2 at 300 Hz mismatch');
assert(nearlyEqual(result.xl(60, result.l3), 1.0610329539459689), 'L3 at 60 Hz mismatch');
assert(nearlyEqual(result.xl(300, result.l3), 5.305164769729845), 'L3 at 300 Hz mismatch');
assert(nearlyEqual(result.xc(60), 26.525823848649225), 'Capacitive reactance at 60 Hz mismatch');
assert(nearlyEqual(result.xc(300), 5.305164769729845), 'Capacitive reactance at 300 Hz mismatch');
assert(nearlyEqual(result.shunt(60), 25.464790894703256), 'Shunt impedance at 60 Hz mismatch');
assert(result.shunt(300) < 1e-12, 'Ideal shunt impedance at tuning is not zero');

for (const invalid of [
  { ...defaults, fundamental: 0 }, { ...defaults, harmonic: -1 }, { ...defaults, harmonic: 5.5 },
  { ...defaults, capacitanceMicroF: Number.NaN }, { ...defaults, l1MilliH: Number.POSITIVE_INFINITY }, { ...defaults, l2MilliH: 0 },
]) {
  let rejected = false;
  try { calculate(invalid); } catch (error) { rejected = error instanceof RangeError; }
  assert(rejected, `Invalid input accepted: ${JSON.stringify(invalid)}`);
}

const [article, component, page, listing, sitemap, rss, sourceVideo, builtVideo, poster] = await Promise.all([
  readFile(paths.article, 'utf8'), readFile(paths.component, 'utf8'), readFile(paths.page, 'utf8'),
  readFile(paths.listing, 'utf8'), readFile(paths.sitemap, 'utf8'), readFile(paths.rss, 'utf8'),
  readFile(paths.sourceVideo), readFile(paths.builtVideo), readFile(paths.poster),
]);

for (const snippet of [
  'noteNumber: 24', 'publicationDate: 2026-12-11', 'category: Power Quality',
  'L3 = 2.814477323 mH', '25.465 Ω', 'Frequently asked questions',
  '/engineering-notes/passive-harmonic-filter-without-shunt-contactor/',
]) assert(article.includes(snippet), `Article missing: ${snippet}`);

for (const snippet of [
  'name="fundamental"', 'name="harmonic"', 'name="capacitance"', 'name="l1"', 'name="l2"',
  'type="reset"', 'data-chart-marker', 'aria-live="polite"', 'Number.isFinite', 'Number.isInteger',
]) assert(component.includes(snippet), `Calculator missing: ${snippet}`);

for (const [name, content] of Object.entries({ listing, sitemap, rss })) {
  assert(content.includes('how-passive-harmonic-filters-work'), `${name} omits Note #24`);
}

for (const snippet of [
  '<title>How Does a Passive Harmonic Filter Work? | ARTPHASE</title>',
  'https://artphase.ca/engineering-notes/how-passive-harmonic-filters-work/',
  'property="og:type" content="article"', 'how-passive-harmonic-filters-work-poster.png',
  '"@type":"TechArticle"', '"@type":"VideoObject"', '"duration":"PT12S"',
  'data-engineering-video', 'aria-describedby="note24-animation-caption"',
  'note24-calculator-form', 'note24-response-caption', 'Visual description',
]) assert(page.includes(snippet), `Generated page missing: ${snippet}`);

assert(poster.subarray(1, 4).toString('ascii') === 'PNG', 'Poster is not a PNG image');
assert(poster.readUInt32BE(16) === 1080 && poster.readUInt32BE(20) === 1350, 'Poster dimensions are not 1080×1350');
const sourceHash = createHash('sha256').update(sourceVideo).digest('hex');
const builtHash = createHash('sha256').update(builtVideo).digest('hex');
assert(sourceHash === '149b722b7cc64b4ce11fd0875c186d1d6794b4c70eaeba9fec7cadf64e184d2e', 'Repository video differs from the approved source');
assert(builtHash === sourceHash, 'Built video differs from the approved source');

console.log('Verified Note #24: default LC calculations, invalid-input rejection, generated metadata, discovery feeds, 1080×1350 poster, and byte-identical approved animation.');
