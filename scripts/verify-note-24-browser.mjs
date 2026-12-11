import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pageUrl = process.argv[2] ?? 'http://127.0.0.1:4321/engineering-notes/how-passive-harmonic-filters-work/';
const browserPath = process.env.ARTPHASE_BROWSER ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9800 + Math.floor(Math.random() * 150);
const qaDirectory = await mkdtemp(join(tmpdir(), 'artphase-note24-browser-'));
const profileDirectory = join(qaDirectory, 'profile');

function assert(condition, message) { if (!condition) throw new Error(message); }
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

const browser = spawn(browserPath, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--disable-background-networking',
  `--user-data-dir=${profileDirectory}`, `--remote-debugging-port=${port}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
let browserErrors = '';
browser.stderr.on('data', chunk => { browserErrors += chunk.toString(); });

for (let attempt = 0; attempt < 100; attempt += 1) {
  try { const response = await fetch(`http://127.0.0.1:${port}/json/version`); if (response.ok) break; } catch {}
  if (attempt === 99) throw new Error(`Browser debugging endpoint did not start. ${browserErrors}`);
  await delay(100);
}

const targetResponse = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' });
assert(targetResponse.ok, 'Could not create browser target');
const target = await targetResponse.json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });

let nextId = 1;
const pending = new Map();
const events = new Map();
socket.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const item = pending.get(message.id); if (!item) return; pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result ?? {}); return;
  }
  const listeners = events.get(message.method) ?? []; events.delete(message.method); listeners.forEach(resolve => resolve(message.params ?? {}));
});
function command(method, params = {}) {
  const id = nextId++; return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
}
function waitForEvent(method) { return new Promise(resolve => { const list = events.get(method) ?? []; list.push(resolve); events.set(method, list); }); }
async function evaluate(expression, awaitPromise = false) {
  const response = await command('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
  if (response.exceptionDetails) throw new Error(`${response.exceptionDetails.text}: ${response.exceptionDetails.exception?.description ?? 'unknown browser exception'}`);
  return response.result?.value;
}
async function setViewport(width, height) {
  await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 650, screenWidth: width, screenHeight: height });
}
async function navigate(url) { const loaded = waitForEvent('Page.loadEventFired'); await command('Page.navigate', { url }); await loaded; await delay(200); }
async function screenshot(name) {
  const capture = await command('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  const path = join(qaDirectory, `${name}.png`); await writeFile(path, Buffer.from(capture.data, 'base64')); return path;
}

await command('Page.enable'); await command('Runtime.enable');
const report = { pageUrl, browserPath, qaDirectory, viewports: {} };
for (const width of [1440, 768, 375, 320]) {
  const height = width >= 768 ? 1000 : 844;
  await setViewport(width, height); await navigate(`${pageUrl}?qa=${width}`);
  const metrics = await evaluate(`(() => {
    const table = document.querySelector('.engineering-table .table-scroll');
    const chart = document.querySelector('.note24-chart-scroll');
    const h1 = document.querySelector('.article-header h1');
    const calculator = document.querySelector('.note24-calculator');
    return {
      width: innerWidth, documentWidth: document.documentElement.scrollWidth,
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      h1Width: h1?.getBoundingClientRect().width, calculatorWidth: calculator?.getBoundingClientRect().width,
      title: document.title, path: location.pathname,
      table: { clientWidth: table?.clientWidth, scrollWidth: table?.scrollWidth, overflowX: table ? getComputedStyle(table).overflowX : null },
      chart: { clientWidth: chart?.clientWidth, scrollWidth: chart?.scrollWidth, overflowX: chart ? getComputedStyle(chart).overflowX : null },
      inputs: document.querySelectorAll('.note24-calculator input, .note24-calculator select').length,
      headings: document.querySelectorAll('.prose h2').length,
    };
  })()`);
  assert(!metrics.horizontalOverflow, `Viewport overflow at ${width}px`);
  assert(metrics.inputs === 5 && metrics.headings >= 9, `Required content missing at ${width}px: ${JSON.stringify(metrics)}`);
  assert(metrics.table.overflowX === 'auto' && metrics.chart.overflowX === 'auto', `Local scrolling missing at ${width}px`);
  const top = await screenshot(`${width}-top`);
  const video = await evaluate(`(async () => {
    const video = document.querySelector('[data-engineering-video]');
    video.scrollIntoView({ block: 'center', behavior: 'instant' });
    const deadline = performance.now() + 5000;
    while (video.currentTime < .15 && !video.error && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
    const box = video.getBoundingClientRect();
    const result = {
      width: box.width, height: box.height, fits: box.left >= -1 && box.right <= innerWidth + 1,
      videoWidth: video.videoWidth, videoHeight: video.videoHeight, duration: video.duration,
      playing: !video.paused && video.currentTime >= .15, loop: video.loop,
      controls: video.controls, inline: video.playsInline, muted: video.muted,
      hasDescription: Boolean(video.getAttribute('aria-label') && document.getElementById(video.getAttribute('aria-describedby'))),
      error: video.error?.message,
    };
    video.pause(); return result;
  })()`, true);
  assert(video.fits && Math.abs(video.height - video.width * 1.25) < 1, `Animation layout failed at ${width}px`);
  assert(video.videoWidth === 1080 && video.videoHeight === 1350 && video.duration === 12, `Unexpected video metadata at ${width}px`);
  assert(video.playing && video.loop && video.controls && video.inline && video.muted && video.hasDescription && !video.error, `Animation playback failed at ${width}px: ${JSON.stringify(video)}`);
  await evaluate(`document.querySelector('.note24-calculator').scrollIntoView({ block: 'start', behavior: 'instant' })`); await delay(100);
  const calculator = await screenshot(`${width}-calculator`);
  report.viewports[width] = { ...metrics, video, screenshots: { top, calculator } };
}

await setViewport(375, 844);
await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await navigate(`${pageUrl}?qa=reduced-motion`);
const reducedMotion = await evaluate(`(async () => {
  const video = document.querySelector('[data-engineering-video]');
  video.scrollIntoView({ block: 'center', behavior: 'instant' });
  await new Promise(resolve => setTimeout(resolve, 400));
  const poster = await fetch(video.poster);
  return { paused: video.paused, loop: video.loop, posterLoaded: poster.ok, controls: video.controls };
})()`, true);
assert(reducedMotion.paused && !reducedMotion.loop && reducedMotion.posterLoaded && reducedMotion.controls, 'Reduced-motion behavior failed');

await command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
await navigate(`${pageUrl}?qa=interaction`);
const interaction = await evaluate(`(() => {
  const text = name => document.querySelector('[data-output="' + name + '"]')?.textContent;
  const form = document.querySelector('#note24-calculator-form');
  const initial = { target: text('target'), l3: text('l3'), l1Fundamental: text('l1-fundamental'), l1Target: text('l1-target'), shuntFundamental: text('shunt-fundamental'), shuntTarget: text('shunt-target') };
  const fundamental = form.querySelector('[name="fundamental"]'); fundamental.value = '50'; fundamental.dispatchEvent(new Event('input', { bubbles: true }));
  const changed = { target: text('target'), l3: text('l3'), firstAxisLabel: document.querySelector('.note24-x-labels text').textContent, marker: document.querySelector('[data-chart-marker-label]').textContent };
  const capacitance = form.querySelector('[name="capacitance"]'); capacitance.value = '0'; capacitance.dispatchEvent(new Event('input', { bubbles: true }));
  const invalid = { ariaInvalid: capacitance.getAttribute('aria-invalid'), statusHidden: document.querySelector('#note24-form-status').hidden };
  form.reset(); form.dispatchEvent(new Event('reset')); return new Promise(resolve => requestAnimationFrame(() => resolve({ initial, changed, invalid, reset: { target: text('target'), l3: text('l3') } })));
})()`, true);
assert(interaction.initial.target === '300 Hz' && interaction.initial.l3 === '2.814477 mH', 'Default calculator result failed');
assert(interaction.initial.l1Fundamental === '0.188 Ω' && interaction.initial.l1Target === '0.942 Ω', 'Default L1 outputs failed');
assert(interaction.initial.shuntFundamental === '25.465 Ω' && interaction.initial.shuntTarget === '0 Ω', 'Default shunt outputs failed');
assert(interaction.changed.target === '250 Hz' && interaction.changed.l3 === '4.052847 mH' && interaction.changed.firstAxisLabel === '50' && interaction.changed.marker === '250 Hz tuning', `50 Hz recalculation or chart update failed: ${JSON.stringify(interaction.changed)}`);
assert(interaction.invalid.ariaInvalid === 'true' && !interaction.invalid.statusHidden, 'Invalid-input handling failed');
assert(interaction.reset.target === '300 Hz' && interaction.reset.l3 === '2.814477 mH', 'Reset failed');
report.reducedMotion = reducedMotion; report.interaction = interaction;

console.log(JSON.stringify(report, null, 2));
socket.close(); browser.kill();
