/**
 * The first-load measurement.
 *
 * It builds the client, serves the production build the way a host serves it, opens a headless
 * Chrome and reads two numbers: the bytes the first load transferred, and the moment the game
 * became interactive. Nothing is measured from inside the client: the bytes come from the host
 * and the moment comes from the DOM, the way a player's browser sees them.
 *
 * Four ways to measure, one per mode:
 *
 *   node scripts/measure.mjs             the cold load, with Chrome's own throttling
 *   node scripts/measure.mjs --wire      the cold load, with the profile on the wire
 *   node scripts/measure.mjs --warm      the second visit, with the cache on
 *   node scripts/measure.mjs --faults    many runs against the server that injects faults
 *
 * The profile is the one the ticket names: 1.6 Mbps down, 750 kbps up, 150 ms of latency. It is
 * the profile Lighthouse calls Slow 4G.
 *
 * This script belongs to the client package. The mock server and the scripts at the
 * repository root are not touched.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect as netConnect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const GAME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = join(GAME_DIR, '..');
const VITE = join(GAME_DIR, 'node_modules', 'vite', 'bin', 'vite.js');
const DIST = join(GAME_DIR, 'dist');

/** The mobile profile the ticket names. */
const PROFILE = {
  label: 'Slow 4G: 1.6 Mbps down, 750 kbps up, 150 ms latency',
  downloadBps: Math.round((1.6 * 1024 * 1024) / 8),
  uploadBps: Math.round((750 * 1024) / 8),
  latencyMs: 150,
};

/** The phone the measurement pretends to be. */
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };

/** How long the page gets before the measurement gives up. */
const DEADLINE_MS = 60_000;

/** How many runs the fault mode makes. */
const FAULT_RUNS = 20;

/**
 * The observer.
 *
 * It watches the loading overlay and the Flip from the first byte of the document, and it
 * records when each thing the player sees actually happened. The labels are the ones the
 * loading screen shows, so the report says which milestones the player really saw.
 */
const OBSERVER = `
(() => {
  const marks = [];
  const seen = new Set();
  let interactive = null;
  let usable = null;
  const record = (name) => {
    if (seen.has(name)) {
      return;
    }
    seen.add(name);
    marks.push({ name, at: performance.now() });
  };
  const observer = new MutationObserver(() => {
    const overlay = document.querySelector('.loading');
    if (overlay) {
      const label = overlay.querySelector('.loading__label');
      if (label && label.textContent) {
        record('label:' + label.textContent);
      }
      if (interactive === null && overlay.classList.contains('loading--hidden')) {
        interactive = performance.now();
        record('interactive');
      }
    }
    const flip = document.querySelector('button.flip');
    if (flip && !flip.disabled && usable === null) {
      usable = performance.now();
      record('usable');
    }
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'disabled'],
    characterData: true,
  });
  window.__measure = {
    marks,
    get interactive() {
      return interactive;
    },
    get usable() {
      return usable;
    },
  };
})();
`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findChrome() {
  const candidates = [
    process.env['CHROME_PATH'],
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  const found = candidates.find((path) => existsSync(path));
  if (found === undefined) {
    throw new Error('no Chrome found: set CHROME_PATH to the browser to measure with');
  }
  return found;
}

/** Runs a command and waits for it. */
function run(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${command} exited with ${String(code)}`));
    });
  });
}

/** Waits for a line the child writes. The colours of the output are stripped. */
function readLine(child, matches) {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const onData = (chunk) => {
      buffer += String(chunk);
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const raw of lines) {
        // The colours of the output are escape sequences, and they are not part of the text.
        // eslint-disable-next-line no-control-regex
        const line = raw.replace(/\u001b\[[0-9;]*m/g, '').trim();
        if (matches(line)) {
          child.stdout?.off('data', onData);
          resolve(line);
          return;
        }
      }
    };
    child.stdout?.on('data', onData);
    child.on('exit', (code) => {
      reject(new Error(`the process exited with ${String(code)} before it said what was needed`));
    });
  });
}

/** Builds the client, so the measured bundle is the one that ships. */
async function buildClient() {
  console.log('building the production bundle');
  await run(process.execPath, [VITE, 'build'], { cwd: GAME_DIR });
}

/** The mock server, on a free port. */
async function startMockServer(faults) {
  const args = ['src/main.ts', '--fixture', 'fixtures/default.json'];
  if (!faults) {
    args.push('--faults', 'off');
  }
  const child = spawn(process.execPath, args, {
    cwd: REPO_ROOT,
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const line = await readLine(child, (text) => text.startsWith('url:'));
  return { child, url: line.slice('url:'.length).trim() };
}

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

/** Every file of the build, with the compressed copy a host would serve. */
function collectFiles(directory, prefix = '') {
  const files = new Map();
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    const name = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      for (const [key, value] of collectFiles(path, name)) {
        files.set(key, value);
      }
      continue;
    }
    const body = readFileSync(path);
    const type = CONTENT_TYPES[entry.name.slice(entry.name.lastIndexOf('.'))];
    files.set(name, {
      body,
      gzip: type !== undefined && type.startsWith('text/') ? gzipSync(body, { level: 9 }) : null,
      type: type ?? 'application/octet-stream',
    });
  }
  return files;
}

/**
 * The link.
 *
 * One bucket of bytes per second for every answer, because a phone's link is the bottleneck
 * and not the connection: six requests over one slow link share it. Each answer waits the
 * latency of the profile before its first byte, and then takes its share of the link.
 */
class Link {
  constructor(rate, latency) {
    this.rate = rate;
    this.latency = latency;
    /** When the link is free again. */
    this.freeAt = 0;
  }

  /** Writes the body over the link and calls back when the last byte is out. */
  send(response, body, requestedAt, done) {
    const start = Math.max(requestedAt + this.latency, this.freeAt);
    this.freeAt = start + (body.length / this.rate) * 1000;
    // Small pieces, often. The browser compiles a script while it arrives when the bytes
    // come in a stream, and compiles it in one go when they do not: the same bundle costs
    // 200 ms of script time streamed and 1 900 ms in one piece.
    const chunk = Math.max(1, Math.round(this.rate / 100));
    let offset = 0;
    const write = () => {
      if (offset >= body.length) {
        response.end();
        done();
        return;
      }
      const end = Math.min(body.length, offset + chunk);
      response.write(body.subarray(offset, end));
      offset = end;
      const due = start + (offset / this.rate) * 1000;
      setTimeout(write, Math.max(0, due - performance.now()));
    };
    setTimeout(write, Math.max(0, start - performance.now()));
  }
}

/**
 * The build, served.
 *
 * The client talks to its own origin, so the game server has to answer on it too. The
 * WebSocket is piped straight through: the handshake is a request, and the frames after it
 * are bytes.
 *
 * The host counts what it sends, because that is the number the player's network pays for.
 */
async function startHost(mockUrl, { paced }) {
  const target = new URL(mockUrl);
  const files = collectFiles(DIST);
  /** What the host sent, per path. */
  const sent = new Map();
  const link = new Link(PROFILE.downloadBps, PROFILE.latencyMs);

  const server = createServer((request, response) => {
    const path = (request.url ?? '/').split('?')[0];
    const file = files.get(path === '/' ? '/index.html' : path);
    if (file === undefined) {
      response.writeHead(404).end('not found');
      return;
    }
    const accepts = String(request.headers['accept-encoding'] ?? '');
    const compressed = accepts.includes('gzip') && file.gzip !== null;
    const body = compressed ? file.gzip : file.body;
    const headers = { 'Content-Type': file.type };
    // The hashed assets are cached forever and the document is not, the way a real host
    // serves a build.
    headers['Cache-Control'] = path.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'no-cache';
    if (compressed) {
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
    }
    const socket = response.socket;
    const before = socket === null ? 0 : socket.bytesWritten;
    response.writeHead(200, { ...headers, 'Content-Length': String(body.length) });
    const done = () => {
      // The bytes the socket wrote for this answer: the body and the headers.
      const bytes = socket === null ? body.length : socket.bytesWritten - before;
      sent.set(path, { bytes, type: file.type });
    };
    if (paced) {
      link.send(response, body, performance.now(), done);
      return;
    }
    response.end(body, done);
  });

  server.on('upgrade', (request, socket, head) => {
    socket.pause();
    const open = () => {
      const upstream = netConnect(Number(target.port), target.hostname, () => {
        const lines = [`GET ${request.url} HTTP/1.1`, `Host: ${target.host}`];
        for (const [name, value] of Object.entries(request.headers)) {
          if (name === 'host') {
            continue;
          }
          lines.push(`${name}: ${Array.isArray(value) ? value.join(', ') : String(value)}`);
        }
        upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
        if (head.length > 0) {
          upstream.write(head);
        }
        socket.resume();
        socket.pipe(upstream);
        upstream.pipe(socket);
      });
      const fail = () => {
        socket.destroy();
        upstream.destroy();
      };
      upstream.on('error', fail);
      socket.on('error', fail);
    };
    if (paced) {
      // The handshake is a request too, and it waits the latency of the link.
      setTimeout(open, PROFILE.latencyMs);
      return;
    }
    open();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return { server, url: `http://127.0.0.1:${String(address.port)}/`, sent };
}

/** The browser, with a profile of its own so nothing is cached. */
async function launchChrome() {
  const profile = mkdtempSync(join(tmpdir(), 'coinflip-measure-'));
  const child = spawn(
    findChrome(),
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      `--window-size=${String(PHONE.width)},${String(PHONE.height)}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  const portFile = join(profile, 'DevToolsActivePort');
  for (let attempt = 0; attempt < 100; attempt++) {
    if (existsSync(portFile)) {
      const port = Number(readFileSync(portFile, 'utf8').split('\n')[0]);
      if (Number.isInteger(port) && port > 0) {
        return { child, profile, port };
      }
    }
    await sleep(100);
  }
  throw new Error('the browser did not open its DevTools port');
}

/** A DevTools session on a fresh page. */
async function openPage(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  const target = await response.json();
  return connect(target.webSocketDebuggerUrl);
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const pending = new Map();
    const handlers = new Map();
    let nextId = 0;

    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== undefined) {
        const entry = pending.get(message.id);
        pending.delete(message.id);
        if (entry === undefined) {
          return;
        }
        if (message.error) {
          entry.reject(new Error(message.error.message));
        } else {
          entry.resolve(message.result);
        }
        return;
      }
      for (const handler of handlers.get(message.method) ?? []) {
        handler(message.params, message.sessionId ?? null);
      }
    });
    socket.addEventListener('error', () => reject(new Error('the DevTools socket failed')));
    socket.addEventListener('open', () =>
      resolve({
        send(method, params = {}, sessionId = null) {
          const id = ++nextId;
          return new Promise((res, rej) => {
            pending.set(id, { resolve: res, reject: rej });
            socket.send(
              JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }),
            );
          });
        },
        on(method, handler) {
          const list = handlers.get(method) ?? [];
          list.push(handler);
          handlers.set(method, list);
        },
        close() {
          socket.close();
        },
      }),
    );
  });
}

/** The kind of an asset, from its type and its url. */
function kindOf(mimeType, url) {
  if (mimeType.includes('html')) {
    return 'html';
  }
  if (mimeType.includes('javascript')) {
    return 'js';
  }
  if (mimeType.includes('css')) {
    return 'css';
  }
  if (mimeType.startsWith('image/') || url.endsWith('.webp')) {
    return 'image';
  }
  return 'other';
}

/**
 * The load, watched from the outside.
 *
 * The network says what was transferred, the DOM says what the player saw, and the two are
 * put on one clock: the network events and the page share the epoch.
 */
async function measure(page, url, host, { throttled, cache, waitFor = 'interactive' }) {
  const assets = new Map();
  const problems = [];
  let loadEventAt = null;
  let calibration = null;

  await page.send('Page.enable');
  await page.send('Network.enable');
  await page.send('Runtime.enable');
  await page.send('Log.enable');
  await page.send('Performance.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: !cache });
  await page.send('Emulation.setDeviceMetricsOverride', PHONE);
  if (throttled) {
    await page.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: PROFILE.latencyMs,
      downloadThroughput: PROFILE.downloadBps,
      uploadThroughput: PROFILE.uploadBps,
    });
  }
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVER });
  // The engine loads its images in a worker, and a worker has its own network. It is paused
  // until the network of its session is on, so the sheet is not missed.
  await page.send('Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: true,
    flatten: true,
  });

  page.on('Target.attachedToTarget', (event) => {
    void (async () => {
      await page.send('Network.enable', {}, event.sessionId);
      await page.send('Runtime.runIfWaitingForDebugger', {}, event.sessionId);
    })();
  });
  page.on('Network.requestWillBeSent', (event, sessionId) => {
    assets.set(`${sessionId ?? ''}|${event.requestId}`, {
      url: event.request.url,
      mimeType: '',
      status: 0,
      decoded: 0,
      finishedAt: null,
    });
    // The first request carries both clocks: the browser's monotonic one and the wall clock
    // of the machine. The difference between them puts every later event on the page's clock.
    if (calibration === null) {
      calibration = event.wallTime - event.timestamp;
    }
  });
  page.on('Network.responseReceived', (event, sessionId) => {
    const asset = assets.get(`${sessionId ?? ''}|${event.requestId}`);
    if (asset) {
      asset.mimeType = event.response.mimeType;
      asset.status = event.response.status;
    }
  });
  page.on('Network.loadingFinished', (event, sessionId) => {
    const asset = assets.get(`${sessionId ?? ''}|${event.requestId}`);
    if (asset) {
      asset.decoded = event.encodedDataLength;
      asset.finishedAt = event.timestamp;
    }
  });
  page.on('Network.loadingFailed', (event, sessionId) => {
    const asset = assets.get(`${sessionId ?? ''}|${event.requestId}`);
    if (asset) {
      asset.status = 0;
      asset.failed = event.errorText;
    }
  });
  page.on('Page.loadEventFired', (event) => {
    loadEventAt = event.timestamp;
  });
  page.on('Runtime.exceptionThrown', (event) => {
    problems.push(`exception: ${event.exceptionDetails.text}`);
  });
  page.on('Log.entryAdded', (event) => {
    if (event.entry.level === 'error') {
      problems.push(`console: ${event.entry.text}`);
    }
  });

  await page.send('Page.navigate', { url });

  // The page gets a minute to become interactive, and a quarter of one to let the player
  // flip: past that the Quote is not coming.
  const deadline = Date.now() + (waitFor === 'usable' ? 15_000 : DEADLINE_MS);
  for (;;) {
    const state = await page.send('Runtime.evaluate', {
      expression: 'JSON.stringify(window.__measure ?? null)',
      returnByValue: true,
    });
    const parsed = state.result.value === undefined ? null : JSON.parse(state.result.value);
    if (parsed !== null && parsed[waitFor] !== null) {
      break;
    }
    if (Date.now() > deadline) {
      if (waitFor === 'usable') {
        // The Flip never came: the player cannot play, and that is the finding.
        break;
      }
      throw new Error(`the game did not become interactive in time\n${problems.join('\n')}`);
    }
    await sleep(50);
  }

  // The page keeps running for a moment, so the last assets of the load are counted.
  await sleep(500);

  const state = await page.send('Runtime.evaluate', {
    expression: `JSON.stringify({
      marks: window.__measure.marks,
      interactive: window.__measure.interactive,
      usable: window.__measure.usable,
      timeOrigin: performance.timeOrigin,
      now: performance.now(),
      navigation: performance.getEntriesByType('navigation').map((entry) => ({
        responseStart: entry.responseStart,
        responseEnd: entry.responseEnd,
        domInteractive: entry.domInteractive,
        domContentLoaded: entry.domContentLoadedEventEnd,
        loadEvent: entry.loadEventEnd,
      })),
      resources: performance.getEntriesByType('resource').map((entry) => ({
        name: entry.name.replace(/^https?:\\/\\/[^/]+/, ''),
        start: Math.round(entry.startTime),
        responseEnd: Math.round(entry.responseEnd),
      })),
      renderer: (() => {
        const canvas = document.querySelector('canvas');
        if (!canvas) return null;
        const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        if (!gl) return 'no context';
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      })(),
    })`,
    returnByValue: true,
  });
  const pageState = JSON.parse(state.result.value);

  // What the main thread did, in the browser's own counters.
  const metrics = await page.send('Performance.getMetrics');
  const counters = {};
  for (const metric of metrics.metrics) {
    counters[metric.name] = metric.value;
  }

  // The browser timestamps and the page's clock are two clocks. The difference between them
  // puts every network event on the page's clock.
  const offset = calibration === null ? 0 : calibration;
  const at = (timestamp) => Math.round((timestamp + offset) * 1000 - pageState.timeOrigin);

  // What the profile really gives. The sheet is served as it is and the script is served
  // compressed, so the two downloads say whether the throttle counts the bytes on the wire
  // or the bytes after they are decoded.
  const sheetUrl = [...assets.values()].find((asset) => asset.url.endsWith('.webp'))?.url;
  const scriptUrl = [...assets.values()]
    .filter((asset) => asset.url.endsWith('.js'))
    .sort((a, b) => b.decoded - a.decoded)[0]?.url;
  const probe = await page.send('Runtime.evaluate', {
    expression: `(async () => {
      const time = async (url) => {
        const start = performance.now();
        const body = await (await fetch(url + '?probe=1', { cache: 'no-store' })).arrayBuffer();
        return { url, bytes: body.byteLength, ms: Math.round(performance.now() - start) };
      };
      const sheet = await time(${JSON.stringify(sheetUrl)});
      const script = await time(${JSON.stringify(scriptUrl)});
      return JSON.stringify({ sheet, script });
    })()`,
    awaitPromise: true,
    returnByValue: true,
  });
  const bandwidth = JSON.parse(probe.result.value);

  const list = [...assets.values()]
    .filter((asset) => asset.url.startsWith('http') && !asset.url.includes('probe=1'))
    .map((asset) => {
      const path = new URL(asset.url).pathname;
      const sent = host.sent.get(path);
      return {
        path,
        kind: kindOf(asset.mimeType, asset.url),
        bytes: sent?.bytes ?? asset.decoded,
        decoded: asset.decoded,
        status: asset.status,
        failed: asset.failed,
        at: asset.finishedAt === null ? null : at(asset.finishedAt),
      };
    })
    .sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
    // The probe asks for two of the files again; the first load is counted once.
    .filter((asset, index, all) => all.findIndex((other) => other.path === asset.path) === index);

  const total = list
    .filter((asset) => asset.status !== 0)
    .reduce((sum, asset) => sum + asset.bytes, 0);

  return {
    profile: PROFILE,
    device: PHONE,
    interactive: Math.round(pageState.interactive),
    usable: pageState.usable === null ? null : Math.round(pageState.usable),
    marks: pageState.marks.map((mark) => ({ name: mark.name, at: Math.round(mark.at) })),
    loadEvent: loadEventAt === null ? null : at(loadEventAt),
    navigation: pageState.navigation[0] ?? null,
    renderer: pageState.renderer,
    resources: pageState.resources,
    counters,
    bandwidth,
    problems,
    total,
    assets: list,
  };
}

function kB(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

function print(report) {
  const totals = new Map();
  let total = 0;
  let atInteractive = 0;
  for (const asset of report.assets) {
    if (asset.status === 0) {
      continue;
    }
    total += asset.bytes;
    totals.set(asset.kind, (totals.get(asset.kind) ?? 0) + asset.bytes);
    if (asset.at !== null && asset.at <= report.interactive) {
      atInteractive += asset.bytes;
    }
  }

  console.log('');
  console.log(`profile: ${report.profile.label}`);
  console.log(
    `device:  ${String(report.device.width)}x${String(report.device.height)} at ` +
      `${String(report.device.deviceScaleFactor)}x, mobile`,
  );
  console.log(`renderer: ${report.renderer ?? 'unknown'}`);
  console.log('');
  console.log('first load');
  for (const kind of ['html', 'js', 'css', 'image', 'other']) {
    if (totals.has(kind)) {
      console.log(`  ${kind.padEnd(6)} ${kB(totals.get(kind))}`);
    }
  }
  console.log(`  ${'total'.padEnd(6)} ${kB(total)}`);
  console.log(`  ${'at interactive'.padEnd(6)} ${kB(atInteractive)}`);
  console.log('');
  console.log('milestones, in milliseconds from the navigation');
  for (const mark of report.marks) {
    console.log(`  ${mark.name.padEnd(24)} ${String(mark.at)}`);
  }
  console.log(`  ${'load event'.padEnd(24)} ${String(report.loadEvent)}`);
  console.log(`  ${'first interactive'.padEnd(24)} ${String(report.interactive)}`);
  if (report.navigation) {
    console.log(
      `  ${'dom content loaded'.padEnd(24)} ${String(report.navigation.domContentLoaded)}`,
    );
  }
  console.log('');
  console.log('assets');
  for (const asset of report.assets) {
    const at = asset.at === null ? '-' : `${String(asset.at)} ms`;
    console.log(
      `  ${asset.path.padEnd(48)} ${kB(asset.bytes).padStart(9)} ${asset.kind.padEnd(6)} ${at}`,
    );
  }
  const bundle = (report.resources ?? []).find((resource) => resource.name.endsWith('.js'));
  if (bundle && report.navigation) {
    const navigation = report.navigation;
    console.log(
      `  the bundle was on disk at ${String(bundle.responseEnd)} ms and the game started at ` +
        `${String(Math.round(navigation.domContentLoaded))} ms: ` +
        `${String(Math.round(navigation.domContentLoaded - bundle.responseEnd))} ms in between`,
    );
  }
  const counters = report.counters ?? {};
  console.log(
    `  the main thread spent ${String(Math.round((counters['ScriptDuration'] ?? 0) * 1000))} ms ` +
      `in scripts, ${String(Math.round((counters['LayoutDuration'] ?? 0) * 1000))} ms in layout and ` +
      `${String(Math.round((counters['RecalcStyleDuration'] ?? 0) * 1000))} ms in styles`,
  );
  const bandwidth = report.bandwidth;
  if (bandwidth) {
    const kbps = (bytes, ms) => ((bytes * 8) / 1000 / (ms / 1000)).toFixed(0);
    console.log(
      `  the profile gives: the sheet ${String(bandwidth.sheet.bytes)} bytes in ` +
        `${String(bandwidth.sheet.ms)} ms (${kbps(bandwidth.sheet.bytes, bandwidth.sheet.ms)} kbps), ` +
        `the script ${String(bandwidth.script.bytes)} bytes in ${String(bandwidth.script.ms)} ms ` +
        `(${kbps(bandwidth.script.bytes, bandwidth.script.ms)} kbps)`,
    );
  }
  if (report.problems.length > 0) {
    console.log('');
    console.log('problems');
    for (const problem of report.problems) {
      console.log(`  ${problem}`);
    }
  }
  console.log('');
}

/** The median of a list of numbers. */
function median(values) {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[middle - 1] + sorted[middle]) / 2)
    : sorted[middle];
}

/**
 * The run against the server that injects faults.
 *
 * The fixture delays 15% of all the Replies by two seconds and answers an internal error
 * every fifteen requests, so this is the number the player lives with: how often the game
 * is playable within three seconds.
 */
async function measureFaults(chrome, host) {
  const runs = [];
  for (let run = 0; run < FAULT_RUNS; run++) {
    const page = await openPage(chrome.port);
    const report = await measure(page, host.url, host, {
      throttled: true,
      cache: false,
      waitFor: 'usable',
    });
    page.close();
    runs.push(report);
    console.log(
      `  run ${String(run + 1).padStart(2)}: interactive ${String(report.interactive).padStart(5)} ms, ` +
        `the Flip enabled ${report.usable === null ? 'never' : `${String(report.usable).padStart(5)} ms`}`,
    );
  }

  const interactive = runs.map((run) => run.interactive);
  const usable = runs.map((run) => run.usable ?? Number.POSITIVE_INFINITY);
  const under = (values) => values.filter((value) => value <= 3000).length;
  const never = usable.filter((value) => !Number.isFinite(value)).length;
  const finite = usable.filter((value) => Number.isFinite(value));
  console.log('');
  console.log(`runs: ${String(runs.length)} with the fixture's faults on`);
  console.log(
    `  first interactive within 3 s: ${String(under(interactive)).padStart(2)}/${String(runs.length)}`,
  );
  console.log(
    `  the Flip enabled within 3 s:  ${String(under(usable)).padStart(2)}/${String(runs.length)}`,
  );
  console.log(
    `  first interactive: median ${String(median(interactive))} ms, worst ${String(Math.max(...interactive))} ms`,
  );
  console.log(
    `  the Flip enabled:  median ${String(median(finite))} ms, worst ` +
      `${String(finite.length === 0 ? 0 : Math.max(...finite))} ms` +
      `${never === 0 ? '' : `, ${String(never)} never came`}`,
  );
  console.log('');
}

async function main() {
  const args = process.argv.slice(2);
  const wire = args.includes('--wire');
  const warm = args.includes('--warm');
  const faults = args.includes('--faults');
  const local = args.includes('--local');
  const shot = args.find((arg) => arg.startsWith('--shot='))?.slice(7);

  await buildClient();

  const mock = await startMockServer(faults);
  const host = await startHost(mock.url, { paced: wire });
  const chrome = await launchChrome();

  try {
    if (faults) {
      await measureFaults(chrome, host);
      return;
    }

    const page = await openPage(chrome.port);
    const report = await measure(page, host.url, host, {
      throttled: !wire && !local,
      cache: warm,
    });
    page.close();
    print(report);

    if (shot) {
      // A picture of what the player sees: the canvas cannot be asserted in a test.
      const picture = await openPage(chrome.port);
      await picture.send('Page.enable');
      await picture.send('Emulation.setDeviceMetricsOverride', PHONE);
      await picture.send('Page.navigate', { url: host.url });
      await sleep(3000);
      const captured = await picture.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(shot, Buffer.from(captured.data, 'base64'));
      picture.close();
      console.log(`a picture of the game: ${shot}`);
      console.log('');
    }

    if (warm) {
      // The second visit, in the same browser: the hashed assets are in the cache now.
      host.sent.clear();
      const second = await openPage(chrome.port);
      const warmReport = await measure(second, host.url, host, { throttled: !wire, cache: true });
      second.close();
      console.log('second visit, with the cache on');
      console.log(`  first interactive: ${String(warmReport.interactive)} ms`);
      console.log(
        `  the Flip enabled:  ${warmReport.usable === null ? 'never' : `${String(warmReport.usable)} ms`}`,
      );
      console.log(`  transferred:       ${kB(warmReport.total)}`);
      for (const asset of warmReport.assets) {
        if (asset.bytes > 0) {
          console.log(`    ${asset.path} ${kB(asset.bytes)}`);
        }
      }
      console.log('');
    }
  } finally {
    chrome.child.kill();
    host.server.close();
    mock.child.kill();
    // The browser holds its profile for a moment after it is killed.
    await sleep(500);
    try {
      rmSync(chrome.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // A profile left in the temporary folder is not worth failing the measurement over.
    }
  }
}

await main();
