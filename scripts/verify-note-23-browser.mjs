import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pageUrl = process.argv[2] ?? 'http://127.0.0.1:4321/engineering-notes/vfd-altitude-temperature-derating/';
const browserPath = process.env.ARTPHASE_BROWSER ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9500 + Math.floor(Math.random() * 300);
const qaDirectory = await mkdtemp(join(tmpdir(), 'artphase-note23-browser-'));
const profileDirectory = join(qaDirectory, 'profile');

function assert(condition, message) { if (!condition) throw new Error(message); }
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const browser = spawn(browserPath, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--disable-background-networking',
  `--user-data-dir=${profileDirectory}`, `--remote-debugging-port=${port}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
let browserErrors = '';
browser.stderr.on('data', (chunk) => { browserErrors += chunk.toString(); });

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
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const item = pending.get(message.id); if (!item) return; pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result ?? {}); return;
  }
  const listeners = events.get(message.method) ?? []; events.delete(message.method); listeners.forEach((resolve) => resolve(message.params ?? {}));
});
function command(method, params = {}) {
  const id = nextId++; return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
}
function waitForEvent(method) { return new Promise((resolve) => { const list = events.get(method) ?? []; list.push(resolve); events.set(method, list); }); }
async function evaluate(expression, awaitPromise = false) {
  const response = await command('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
  if (response.exceptionDetails) throw new Error(`${response.exceptionDetails.text}: ${response.exceptionDetails.exception?.description ?? 'unknown browser exception'}`); return response.result?.value;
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
    const chart = document.querySelector('.note23-chart-scroll');
    const h1 = document.querySelector('.article-header h1');
    const calc = document.querySelector('.note23-calculator');
    return {
      width: innerWidth, documentWidth: document.documentElement.scrollWidth,
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      h1Width: h1?.getBoundingClientRect().width, calculatorWidth: calc?.getBoundingClientRect().width,
      title: document.title, path: location.pathname, bodyStart: document.body?.innerText.slice(0, 120),
      table: { clientWidth: table?.clientWidth, scrollWidth: table?.scrollWidth, overflowX: table ? getComputedStyle(table).overflowX : null },
      chart: { clientWidth: chart?.clientWidth, scrollWidth: chart?.scrollWidth, overflowX: chart ? getComputedStyle(chart).overflowX : null },
      inputs: document.querySelectorAll('.note23-calculator input').length,
      headings: document.querySelectorAll('.prose h2').length,
    };
  })()`);
  assert(!metrics.horizontalOverflow, `Viewport overflow at ${width}px`);
  assert(metrics.inputs === 5 && metrics.headings >= 13, `Required content missing at ${width}px: ${JSON.stringify(metrics)}`);
  assert(metrics.table.overflowX === 'auto' && metrics.chart.overflowX === 'auto', `Local scrolling missing at ${width}px`);
  const top = await screenshot(`${width}-top`);
  await evaluate(`document.querySelector('.note23-calculator').scrollIntoView({ block: 'center', behavior: 'instant' })`); await delay(100);
  const calculator = await screenshot(`${width}-calculator`);
  await evaluate(`document.querySelector('.note23-contour').scrollIntoView({ block: 'center', behavior: 'instant' })`); await delay(100);
  const contour = await screenshot(`${width}-contour`);
  report.viewports[width] = { ...metrics, screenshots: { top, calculator, contour } };
}

await setViewport(375, 844); await navigate(`${pageUrl}?qa=interaction`);
const interaction = await evaluate(`(() => {
  const set = (id, value) => { const input = document.querySelector(id); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
  set('#note23-altitude', '2500'); set('#note23-temperature', '40'); set('#note23-rated', '100'); set('#note23-required', '90');
  const result = (name) => document.querySelector('[data-result="' + name + '"]')?.textContent;
  const thermal = { available: result('available'), factor: result('factor'), minimum: result('minimum-rating'), grounding: !document.querySelector('[data-warning="grounding"]').hidden };
  set('#note23-pressure', '69.9');
  const pressureOut = !document.querySelector('[data-warning="pressure-out"]').hidden;
  set('#note23-altitude', '4001');
  const invalid = { resultsHidden: document.querySelector('#note23-results').hidden, ariaInvalid: document.querySelector('#note23-altitude').getAttribute('aria-invalid') };
  return { thermal, pressureOut, invalid };
})()`);
assert(interaction.thermal.available === '85.0' && interaction.thermal.factor === '0.850', 'Interactive 2,500 m / 40°C result failed');
assert(interaction.thermal.minimum === '105.88' && interaction.thermal.grounding, 'Sizing or grounding warning failed');
assert(interaction.pressureOut, 'Out-of-range pressure warning failed');
assert(interaction.invalid.resultsHidden && interaction.invalid.ariaInvalid === 'true', 'Invalid elevation handling failed');
report.interaction = interaction;

console.log(JSON.stringify(report, null, 2));
socket.close(); browser.kill();
