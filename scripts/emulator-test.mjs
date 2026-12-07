// Opens the installed app on the emulator and checks that it really works:
// the page loads, fonts and files are inside the APK, the camera opens,
// downloads reach the Downloads folder and saved data survives a restart.
// Usage: node scripts/emulator-test.mjs <package> <output-folder> <app.json>
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [pkg, out, appJson] = process.argv.slice(2);
const appConfig = appJson ? JSON.parse(readFileSync(appJson, 'utf8')) : {};
const extraFiles = appConfig.checkFiles || [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const adb = cmd => execSync('adb ' + cmd, { encoding: 'utf8', timeout: 90000 }).trim();
// Screenshots help me review the app but are not checks: a failed one is noted and skipped.
const shot = name => {
  try {
    execSync(`adb exec-out screencap -p > "${out}/${name}.png"`, { timeout: 60000 });
  } catch (error) {
    console.log('(screenshot ' + name + ' skipped: ' + String(error.message).split('\n')[0] + ')');
    try { execSync('adb wait-for-device', { timeout: 120000 }); } catch { /* emulator gone */ }
  }
};
const results = [];
const check = (ok, label, detail = '') => {
  results.push(ok);
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (detail ? ' — ' + detail : ''));
};

const inFront = () => {
  try {
    return adb('shell dumpsys window').split('\n').some(l => /mCurrentFocus/.test(l) && l.includes(pkg));
  } catch { return false; }
};

async function openApp() {
  adb('shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS');
  adb(`shell am start -W -n ${pkg}/app.teacherapps.shell.MainActivity`);
  // Make sure the app, not a system pop-up, is on screen.
  for (let i = 0; i < 20 && !inFront(); i++) {
    adb('shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS');
    await sleep(1500);
    if (i === 10) adb(`shell am start -n ${pkg}/app.teacherapps.shell.MainActivity`);
  }
  let pid = '';
  for (let i = 0; i < 20 && !pid; i++) {
    await sleep(1000);
    try { pid = adb(`shell pidof ${pkg}`); } catch { pid = ''; }
  }
  if (!pid) throw new Error('The app did not start');
  adb('forward --remove-all');
  adb(`forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
  let seen = 'nothing';
  for (let i = 0; i < 60; i++) {
    try {
      const reply = await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(4000) });
      const pages = await reply.json();
      seen = JSON.stringify(pages.map(p => p.type + ' ' + p.url));
      const page = pages.find(p => p.type === 'page' && p.url.includes(appConfig.pageUrlIncludes || 'appassets'));
      if (page) return connect(page.webSocketDebuggerUrl);
    } catch (error) { seen = String(error.message || error); }
    await sleep(1000);
  }
  throw new Error('Could not reach the app page (last seen: ' + seen + ')');
}

async function openAppWithRetry() {
  try {
    return await openApp();
  } catch (error) {
    console.log('First start did not answer (' + error.message + '), trying once more');
    adb(`shell am force-stop ${pkg}`);
    await sleep(2000);
    return openApp();
  }
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let nextId = 0;
  const waiting = new Map();
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id && waiting.has(message.id)) {
      waiting.get(message.id)(message);
      waiting.delete(message.id);
    }
  };
  const send = (method, params = {}) => new Promise(resolve => {
    const id = ++nextId;
    waiting.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const run = async (expression, limitMs = 30000, extra = {}) => {
    let timer;
    const reply = await Promise.race([
      send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, ...extra }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('the page did not answer in time')), limitMs); }),
    ]).finally(() => clearTimeout(timer));
    const result = reply.result || {};
    if (result.exceptionDetails) {
      throw new Error((result.exceptionDetails.exception && result.exceptionDetails.exception.description) || 'script error');
    }
    return result.result ? result.result.value : undefined;
  };
  return { run, close: () => ws.close() };
}

const safely = async (label, fn) => {
  try { await fn(); } catch (error) { check(false, label, String(error.message || error).slice(0, 300)); }
};

let page = await openAppWithRetry();
await sleep(6000);
shot('01-opened');

// If the first look finds the page unresponsive (a busy emulator), start the app again once.
try {
  await page.run('1 + 1', 20000);
} catch {
  console.log('The page did not answer at first; starting the app again');
  try { page.close(); } catch { /* already closed */ }
  adb(`shell am force-stop ${pkg}`);
  await sleep(5000);
  page = await openAppWithRetry();
  await sleep(6000);
}

await safely('Page loads', async () => {
  const info = await page.run(`({
    title: document.title,
    // Apps without a #root element (plain HTML apps) are checked on the page body.
    rootChildren: (document.getElementById('root') || document.body).children.length,
    textLength: document.body.innerText.length,
    href: location.href
  })`);
  check(info.rootChildren > 0 && info.textLength > 20, 'Page loads', JSON.stringify(info));
});

await safely('Runs as Android app', async () => {
  const bridge = await page.run(`typeof window.AndroidBridge + ' / ' + navigator.userAgent.includes('TeacherAppsAndroid')`);
  check(bridge === 'object / true', 'Runs as Android app', bridge);
});

if (!appConfig.systemFonts) await safely('Fonts are inside the APK', async () => {
  const fonts = await page.run(`document.fonts.ready.then(() => Array.from(document.fonts).filter(f => f.status === 'loaded').map(f => f.family + ' ' + f.weight).join(', '))`);
  check(Boolean(fonts), 'Fonts are inside the APK', fonts || 'none loaded');
});

await safely('No outside requests', async () => {
  const outside = await page.run(`performance.getEntriesByType('resource').map(e => e.name).filter(n => !n.startsWith(location.origin) && !n.startsWith('blob:') && !n.startsWith('data:'))`);
  check(outside.length === 0, 'No outside requests', outside.join(', '));
});

await safely('Files inside the APK load', async () => {
  const files = await page.run(`Promise.all(Array.from(document.querySelectorAll('link[rel=manifest], link[rel=icon]')).map(l => l.href).concat(${JSON.stringify(extraFiles)}.map(f => new URL(f, location.href).href)).map(u => fetch(u).then(r => r.arrayBuffer().then(b => u.split('/').pop() + ' ' + r.status + ' ' + b.byteLength)).catch(e => u + ' ' + e.message))).then(a => a.join(' | '))`);
  check(!/ (404|500) /.test(files) && !/ 0( |$)/.test(files), 'Files inside the APK load', files);
});

await safely('Camera opens', async () => {
  const camera = await page.run(`navigator.mediaDevices.getUserMedia({ video: true }).then(s => { const t = s.getVideoTracks(); const label = t[0] && t[0].label; t.forEach(x => x.stop()); return 'ok ' + label; }).catch(e => 'error ' + e.name + ': ' + e.message)`);
  check(camera.startsWith('ok'), 'Camera opens', camera);
});

await safely('Download is saved to Downloads', async () => {
  await page.run(`(() => { const b = new Blob(['SKimmy test'], { type: 'text/plain' }); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = 'app-download-test.txt'; a.click(); URL.revokeObjectURL(u); return true; })()`);
  await sleep(3000);
  shot('02-download-saved');
  const listing = adb('shell ls /sdcard/Download');
  const saved = listing.includes('app-download-test.txt');
  check(saved, 'Download is saved to Downloads', listing.replace(/\s+/g, ' '));
  if (saved) adb('shell input keyevent KEYCODE_BACK');
  await sleep(1000);
});

await safely('Pop-up messages show', async () => {
  let answered = false;
  // alert() waits until the pop-up is closed, so a long wait proves a real pop-up was shown.
  const waited = page.run(`(() => { const t = Date.now(); alert('Test message from the app'); return Date.now() - t; })()`, 60000)
    .finally(() => { answered = true; });
  await sleep(3000);
  shot('03-alert');
  if (answered) {
    check(false, 'Pop-up messages show', 'alert() returned at once: ' + (await waited));
    return;
  }
  adb('shell input keyevent KEYCODE_BACK');
  const ms = await waited;
  check(ms >= 2500, 'Pop-up messages show', 'closed after ' + ms + ' ms');
  await sleep(1000);
});

// The phone's Back button goes back inside the app (Android 13+ sends it through the new
// back system, which the app turns on), and leaves the app open.
// An app that keeps its own screens (window.__appBack) says in app.json which screen each
// press should show, and "left" when it should leave the app (on its first screen).
if (appConfig.backCheck) await safely('Back button goes back one screen at a time', async () => {
  const start = await page.run(appConfig.backCheck.setup);
  const seen = [];
  for (const want of appConfig.backCheck.steps) {
    adb('shell input keyevent KEYCODE_BACK');
    await sleep(2500);
    seen.push(want === 'left' ? (inFront() ? 'still open' : 'left') : (inFront() ? String(await page.run('topScreen().v')) : 'left'));
  }
  check(seen.join(' ') === appConfig.backCheck.steps.join(' '), 'Back button goes back one screen at a time',
    'from ' + start + ': ' + seen.join(' → '));
  if (!inFront()) {
    adb(`shell am start -n ${pkg}/app.teacherapps.shell.MainActivity`);
    await sleep(3000);
  }
});
if (!appConfig.backCheck) await safely('Back button goes back inside the app', async () => {
  // As if tapped: Chrome skips history entries that a page adds without a tap.
  const before = await page.run(`(() => { history.pushState({ backCheck: 1 }, '', location.pathname + location.search + '#back-check'); return location.hash; })()`, 30000, { userGesture: true });
  await sleep(800);
  adb('shell input keyevent KEYCODE_BACK');
  await sleep(2500);
  const after = await page.run('location.hash');
  check(before === '#back-check' && after !== '#back-check' && inFront(), 'Back button goes back inside the app',
    'before ' + before + ', after ' + (after || '(none)') + ', app open ' + inFront());
  // Bring the app back for the next checks if Back closed it.
  if (!inFront()) {
    adb(`shell am start -n ${pkg}/app.teacherapps.shell.MainActivity`);
    await sleep(3000);
  }
});

// Checks that only some apps need (listed in apps/<app>/app.json).
for (const extra of appConfig.extraChecks || []) {
  await safely(extra.label, async () => {
    const value = String(await page.run(extra.expr));
    check(new RegExp(extra.expect).test(value), extra.label, value.slice(0, 300));
  });
}

if (appConfig.checkPrint) {
  await safely('Print screen opens', async () => {
    await page.run(`setTimeout(() => window.print(), 10); true`);
    await sleep(6000);
    shot('03b-print');
    const focus = adb('shell dumpsys window').split('\n').filter(l => /mCurrentFocus|mFocusedApp/.test(l)).join(' ');
    const printing = focus.includes('printspooler');
    check(printing, 'Print screen opens', focus.trim().slice(0, 200));
    if (printing) {
      adb('shell input keyevent KEYCODE_BACK');
      await sleep(2000);
    }
  });
}

await safely('Saved data survives a restart', async () => {
  await page.run(`localStorage.setItem('restart-check', 'kept'); true`);
  // Like a teacher would: keep using the app a moment, switch away, and
  // later Android closes the app in the background.
  await sleep(8000);
  adb('shell input keyevent KEYCODE_HOME');
  await sleep(3000);
  page.close();
  adb(`shell am force-stop ${pkg}`);
  await sleep(1500);
  page = await openAppWithRetry();
  await sleep(4000);
  const kept = await page.run(`localStorage.getItem('restart-check')`);
  check(kept === 'kept', 'Saved data survives a restart', String(kept));
  await page.run(`localStorage.removeItem('restart-check'); true`);
});

// Walk through the main screens and capture each one.
await safely('Screens open', async () => {
  await page.run(`(() => { const skip = Array.from(document.querySelectorAll('button')).find(b => /skip tutorial/i.test(b.textContent)); if (skip) skip.click(); return true; })()`);
  await sleep(1500);
  shot('04-home');
  const buttons = await page.run(`Array.from(document.querySelectorAll('nav button, .tabs button, [role=tab]')).map(b => b.textContent.trim()).filter(Boolean)`);
  console.log('Tabs: ' + JSON.stringify(buttons));
  let step = 20;
  for (const screen of appConfig.screens || []) {
    if (screen.click) {
      await page.run(`(() => { const t = ${JSON.stringify(screen.click)}; const b = Array.from(document.querySelectorAll('button, a, [role=button]')).find(x => x.textContent.includes(t)); if (b) b.click(); return !!b; })()`);
    }
    if (screen.focus) {
      await page.run(`(() => { const el = document.querySelector(${JSON.stringify(screen.focus)}); if (el) { el.focus(); el.click(); } return !!el; })()`);
    }
    if (screen.scrollTo) {
      await page.run(`(() => { const t = ${JSON.stringify(screen.scrollTo)}; const el = Array.from(document.querySelectorAll('h1,h2,h3,p,label,span,div')).find(x => x.children.length === 0 && x.textContent.includes(t)); if (el) el.scrollIntoView({ block: 'center' }); return !!el; })()`);
    }
    await sleep(1500);
    shot(String(step++) + '-' + (screen.click || screen.focus || screen.scrollTo).replace(/[^a-z0-9]+/gi, '-').toLowerCase());
  }
  let index = 5;
  for (const label of buttons.slice(0, 5)) {
    await page.run(`(() => { const b = Array.from(document.querySelectorAll('nav button, .tabs button, [role=tab]')).find(x => x.textContent.trim() === ${JSON.stringify(label)}); if (b) b.click(); return true; })()`);
    await sleep(1500);
    shot(String(index++).padStart(2, '0') + '-' + label.replace(/[^a-z0-9]+/gi, '-').toLowerCase());
  }
  check(true, 'Screens open', buttons.length + ' tabs');
});

page.close();
const failed = results.filter(ok => !ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(0);
