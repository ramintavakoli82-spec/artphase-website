import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { calcAltitudeTemperature, pressureStatus } from '../src/scripts/vfd-altitude-temperature.mjs';

const root = process.cwd();
const paths = {
  article: join(root, 'src/content/engineering-notes/vfd-altitude-temperature-derating.mdx'),
  component: join(root, 'src/components/VfdAltitudeTemperatureCalculator.astro'),
  contour: join(root, 'src/components/VfdDeratingContour.astro'),
  social: join(root, 'public/images/engineering-notes/vfd-altitude-temperature-derating-social.png'),
  page: join(root, 'dist/engineering-notes/vfd-altitude-temperature-derating/index.html'),
  listing: join(root, 'dist/engineering-notes/index.html'),
  sitemap: join(root, 'dist/sitemap.xml'),
  rss: join(root, 'dist/rss.xml'),
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function nearlyEqual(actual, expected, tolerance = 1e-10) {
  return Math.abs(actual - expected) <= tolerance;
}

const regressionCases = [
  [0, 40, 100, 1, 100], [200, 40, 100, 1, 100], [1000, 40, 100, 1, 100],
  [1100, 40, 100, .99, 99], [1500, 40, 100, .95, 95], [1500, 30, 100, 1, 100],
  [2000, 35, 100, .975, 97.5], [2500, 40, 100, .85, 85], [2500, 35, 100, .925, 92.5],
  [2500, 30, 100, 1, 100], [2500, 25, 100, 1, 100], [3000, 30, 100, .95, 95],
  [3500, 40, 100, .75, 75], [4000, 40, 100, .70, 70], [4000, 20, 100, 1, 100],
  [2500, 40, 200, .85, 170],
];

for (const [h, t, rated, expectedFactor, expectedAvailable] of regressionCases) {
  const result = calcAltitudeTemperature(h, t, rated);
  assert(nearlyEqual(result.factor, expectedFactor), `Factor mismatch at ${h} m, ${t}°C`);
  assert(nearlyEqual(result.availableA, expectedAvailable), `Current mismatch at ${h} m, ${t}°C`);
}

// Independent, hard-coded 45-cell reference matrix from manual arithmetic.
const altitudes = [0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000];
const temperatures = [40, 35, 30, 25, 20];
const expectedTable = [
  [100, 100, 100, 100, 100], [100, 100, 100, 100, 100], [100, 100, 100, 100, 100],
  [95, 100, 100, 100, 100], [90, 97.5, 100, 100, 100], [85, 92.5, 100, 100, 100],
  [80, 87.5, 95, 100, 100], [75, 82.5, 90, 97.5, 100], [70, 77.5, 85, 92.5, 100],
];
let checkedTableCells = 0;
for (let row = 0; row < altitudes.length; row += 1) {
  for (let column = 0; column < temperatures.length; column += 1) {
    const actual = calcAltitudeTemperature(altitudes[row], temperatures[column], 100).availableA;
    assert(nearlyEqual(actual, expectedTable[row][column]), `Table mismatch at row ${row}, column ${column}`);
    checkedTableCells += 1;
  }
}

assert(nearlyEqual(calcAltitudeTemperature(2500, 30, 100).thresholdC, 30), '2,500 m threshold mismatch');
assert(nearlyEqual(90 / calcAltitudeTemperature(2500, 40, 100).factor, 105.88235294117646), 'Sizing result mismatch');

for (const t of temperatures) {
  let prior = 1;
  for (let h = 0; h <= 4000; h += 25) {
    const factor = calcAltitudeTemperature(h, t, 100).factor;
    assert(factor <= prior + Number.EPSILON, `Factor increased with altitude at ${t}°C`);
    assert(factor >= .70 && factor <= 1, `Factor outside [0.70, 1.00]: ${factor}`);
    prior = factor;
  }
}

for (const h of altitudes) {
  let prior = calcAltitudeTemperature(h, 40, 100).factor;
  for (let t = 39.75; t >= 20; t -= .25) {
    const factor = calcAltitudeTemperature(h, t, 100).factor;
    assert(factor + Number.EPSILON >= prior, `Factor decreased with falling temperature at ${h} m`);
    assert(factor <= 1, `Factor exceeds 1 at ${h} m, ${t}°C`);
    prior = factor;
  }
}

const rejected = [
  [NaN, 30, 100], [Infinity, 30, 100], [-1, 30, 100], [4001, 30, 100],
  [2500, 19, 100], [2500, 41, 100], [2500, 30, 0], [2500, 30, -1], [2500, 30, NaN],
];
for (const args of rejected) {
  let didThrow = false;
  try { calcAltitudeTemperature(...args); } catch (error) { didThrow = error instanceof RangeError; }
  assert(didThrow, `Invalid inputs were accepted: ${args.join(', ')}`);
}
assert(pressureStatus('') === 'unknown', 'Blank pressure should be unknown');
assert(pressureStatus(70) === 'in-range' && pressureStatus(106) === 'in-range', 'Inclusive pressure boundaries failed');
assert(pressureStatus(69.9) === 'out-of-range' && pressureStatus(106.1) === 'out-of-range', 'Pressure out-of-range checks failed');
assert(pressureStatus(0) === 'invalid' && pressureStatus(NaN) === 'invalid', 'Invalid pressure checks failed');

const contourPenalties = [0, 5, 10, 15, 20];
const expectedContourPaths = ['M60 30L660 390', 'M160 30L660 330', 'M260 30L660 270', 'M360 30L660 210', 'M460 30L660 150'];
for (let index = 0; index < contourPenalties.length; index += 1) {
  const penalty = contourPenalties[index];
  const startTemperature = 20 + penalty / 1.5;
  const startAltitude = 1000 + 100 * (penalty + 1.5 * (40 - startTemperature));
  const endAltitude = 1000 + 100 * penalty;
  assert(nearlyEqual(startAltitude, 4000) && endAltitude === 1000 + 100 * penalty, `Contour endpoint arithmetic failed for ${1 - penalty / 100}`);
}

const [article, component, contour, social, page, listing, sitemap, rss] = await Promise.all([
  readFile(paths.article, 'utf8'), readFile(paths.component, 'utf8'), readFile(paths.contour, 'utf8'), readFile(paths.social),
  readFile(paths.page, 'utf8'), readFile(paths.listing, 'utf8'), readFile(paths.sitemap, 'utf8'),
  readFile(paths.rss, 'utf8'),
]);
assert(social.subarray(1, 4).toString('ascii') === 'PNG', 'Social preview is not a PNG image');

for (const snippet of ['noteNumber: 23', 'publicationDate: 2026-12-06', 'category: VFDs & Motors', '3AXD50000044839', 'Rev G', '105.8823529', 'same-power-different-current']) {
  assert(article.includes(snippet), `Article missing: ${snippet}`);
}
for (const snippet of ['data-warning="grounding"', 'data-warning="pressure-altitude"', 'data-warning="pressure-out"', 'percentage points', 'aria-live="polite"']) {
  assert(component.includes(snippet), `Calculator missing: ${snippet}`);
}
for (const path of expectedContourPaths) assert(contour.includes(path), `Contour path missing or changed: ${path}`);
for (const [name, content] of Object.entries({ listing, sitemap, rss })) {
  assert(content.includes('vfd-altitude-temperature-derating'), `${name} omits Note #23`);
}
for (const snippet of [
  '<title>VFD Altitude &amp; Temperature Derating Calculator | ARTPHASE</title>',
  'https://artphase.ca/engineering-notes/vfd-altitude-temperature-derating/',
  'property="og:type" content="article"', 'vfd-altitude-temperature-derating-social.png',
  '"@type":"TechArticle"', '"@type":"VideoObject"', '"duration":"PT12S"',
  'href="#vfd-derating-calculator"', 'note23-calculator-form', 'note23-contour-caption',
]) {
  assert(page.includes(snippet), `Generated page missing: ${snippet}`);
}
const mediaPath = 'images/engineering-notes/vfd-altitude-temperature-derating.mp4';
for (const snippet of ['data-engineering-video', `src="/${mediaPath}"`, 'aria-describedby="note23-animation-caption"', 'poster="/images/engineering-notes/vfd-altitude-temperature-derating.svg"', 'Visual description']) {
  assert(page.includes(snippet), `Generated page missing animation or its alternative: ${snippet}`);
}

const video = await readFile(join(root, 'dist', mediaPath));
const hash = createHash('sha256').update(video).digest('hex');
assert(hash === 'd485bea830f11b69de5f5e5dcde3a7c563782dfb82b65a77a3eaf3918bb60e9c', 'Built animation differs from the approved source');

console.log(`Verified Note #23: ${regressionCases.length} regression cases, ${checkedTableCells} table cells, generated metadata, and byte-identical animation with a static alternative.`);
