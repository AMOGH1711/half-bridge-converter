'use strict';
/* Half-Bridge Simulator, Electron main process.
   Serves the program from its own folder over app://hb, keeps the session, the component library and the stored datasheets
   in the user data folder, and reads and writes project and export files. The program works without a network: every
   request that is not for its own files is refused. */
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, protocol, nativeTheme, clipboard, screen, session: esession } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const fsp = fs.promises;

const APP_NAME = 'Half-Bridge Simulator';
const APP_DIR = path.join(__dirname, 'app');
const ORIGIN = 'app://hb';
const PROJECT_EXT = 'hbsim';
const PROJECT_FORMAT = 'hb-sim-project';
const BACK = { light: '#eef0f3', dark: '#17191d' };
const CSP = ["default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "font-src 'self' data: blob:", "connect-src 'self' blob: data:", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'"].join('; ');
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2', wasm: 'application/wasm' };

app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId('com.hbsim.desktop');   // matches the installer's shortcuts
/* No spell checking: there is no prose to check, and Chromium would otherwise try to download a dictionary. */
app.on('session-created', (s) => { s.setSpellCheckerEnabled(false); s.setSpellCheckerLanguages([]); });
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

let win = null;
let pageReady = false;
let pendingOpen = projectArg(process.argv);
let lastDir = null;

/* ---------- files in the user data folder ---------- */
const dataFile = (n) => path.join(app.getPath('userData'), n);
function readJSONFile(n, fallback) { try { return JSON.parse(fs.readFileSync(dataFile(n), 'utf8')); } catch (e) { return fallback; } }
const queues = new Map();
function writeJSONFile(n, obj) {
  const text = JSON.stringify(obj);
  const run = async () => { const p = dataFile(n), tmp = `${p}.${process.pid}.tmp`; await fsp.mkdir(path.dirname(p), { recursive: true }); await fsp.writeFile(tmp, text); await fsp.rename(tmp, p); };
  const next = (queues.get(n) || Promise.resolve()).then(run).catch((e) => console.error(`Could not write ${n}:`, e.message));
  queues.set(n, next); return next;
}
const safeName = (s) => String(s || 'untitled').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').slice(0, 120);
function projectArg(argv) { return (argv || []).slice(1).find((a) => typeof a === 'string' && a.toLowerCase().endsWith(`.${PROJECT_EXT}`) && fs.existsSync(a)) || null; }
function tryParse(s) { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : undefined; } catch (e) { return undefined; } }

/* ---------- settings: theme and recent projects ---------- */
let settings = { theme: 'system', recent: [] };
function loadSettings() {
  const s = readJSONFile('settings.json', {}) || {};
  settings = { theme: ['light', 'dark', 'system'].includes(s.theme) ? s.theme : 'system', recent: (Array.isArray(s.recent) ? s.recent : []).filter((p) => typeof p === 'string' && fs.existsSync(p)).slice(0, 8) };
  /* Version 1 stored an API key, a model and a workspace here. Version 2 has no use for them, so they are deleted. */
  if ('key' in s || 'model' in s || 'workspace' in s) saveSettings();
}
const saveSettings = () => writeJSONFile('settings.json', settings);
function addRecent(p) { settings.recent = [p, ...settings.recent.filter((x) => x !== p)].slice(0, 8); saveSettings(); try { app.addRecentDocument(p); } catch (e) { /* not supported here */ } }

/* ---------- window ---------- */
function visibleBounds(b) {
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite) || b.width < 400 || b.height < 300) return false;
  return screen.getAllDisplays().some(({ workArea: a }) => b.x < a.x + a.width - 80 && b.x + b.width > a.x + 80 && b.y >= a.y - 10 && b.y < a.y + a.height - 80);
}
const back = () => (nativeTheme.shouldUseDarkColors ? BACK.dark : BACK.light);
function createWindow() {
  const st = readJSONFile('window.json', {}) || {};
  const opts = {
    width: 1480, height: 920, minWidth: 980, minHeight: 620, show: false, title: APP_NAME, backgroundColor: back(), autoHideMenuBar: true, icon: path.join(APP_DIR, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  };
  if (visibleBounds(st)) Object.assign(opts, { x: st.x, y: st.y, width: st.width, height: st.height });
  win = new BrowserWindow(opts);
  if (st.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('page-title-updated', (e) => e.preventDefault());
  win.on('close', () => { try { fs.mkdirSync(app.getPath('userData'), { recursive: true }); fs.writeFileSync(dataFile('window.json'), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch (e) { /* keep the old position */ } });
  win.on('closed', () => { win = null; pageReady = false; });
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(`${ORIGIN}/`)) { e.preventDefault(); openExternal(url); } });
  wc.on('did-start-loading', () => { pageReady = false; });
  wc.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit') return;
    dialog.showMessageBox(win, { type: 'error', message: 'The simulator stopped unexpectedly.', detail: `Reason: ${d.reason}. It will reload with your last session.`, buttons: ['Reload'] }).then(() => { if (win) wc.reload(); });
  });
  win.loadURL(`${ORIGIN}/index.html`);
}
/* links (datasheets, shops) open in the normal browser, never in the program */
function openExternal(url) { try { const u = new URL(url); if (['https:', 'http:', 'mailto:'].includes(u.protocol)) shell.openExternal(u.toString()); } catch (e) { /* not a URL */ } }
function send(action, arg) { if (win && !win.isDestroyed()) win.webContents.send('menu', action, arg); }
function setTitle(t) {
  if (!win) return; const name = String((t && t.name) || 'Untitled'), dirty = !!(t && t.dirty), mac = process.platform === 'darwin';
  win.setTitle(`${dirty && !mac ? '• ' : ''}${name} - ${APP_NAME}`);
  if (mac) { win.setDocumentEdited(dirty); win.setRepresentedFilename(t && t.path ? String(t.path) : ''); }
}

/* ---------- menu ----------
   The menus are defined once, in the page. Windows shows them inside the window; on macOS the same list, sent by the page,
   becomes the menu bar at the top of the screen. */
const clean = (x, n = 160) => String(x == null ? '' : x).slice(0, n);
function item(i) {
  if (!i || i.type === 'separator') return { type: 'separator' };
  if (i.role && ['cut', 'copy', 'paste', 'selectAll', 'togglefullscreen', 'zoomIn', 'zoomOut', 'resetZoom', 'close'].includes(i.role)) return { role: i.role };
  if (Array.isArray(i.items)) return { label: clean(i.label), submenu: i.items.slice(0, 80).map(item) };
  const o = { label: clean(i.label), enabled: i.enabled !== false, click: () => send('cmd', { id: i.id, arg: i.arg }) };
  if (i.accel) o.accelerator = clean(i.accel, 40); if (i.checked !== undefined) { o.type = 'checkbox'; o.checked = !!i.checked; } return o;
}
function macMenu(model) {
  const about = { label: `About ${APP_NAME}`, click: () => send('cmd', { id: 'help.about' }) };
  return [{ label: APP_NAME, submenu: [about, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] },
    ...(Array.isArray(model) ? model : []).slice(0, 14).map((m) => ({ label: clean(m.label, 30), submenu: (m.items || []).slice(0, 80).map(item) })), { role: 'windowMenu' }];
}
function setMenu(model) {
  if (process.platform !== 'darwin') { Menu.setApplicationMenu(null); return; }
  try { Menu.setApplicationMenu(Menu.buildFromTemplate(macMenu(model))); } catch (e) { console.error('Menu:', e.message); }
}
module.exports = { macMenu };   // for the tests

/* ---------- requests from the page ---------- */
const dsDir = () => dataFile('datasheets');
const dsPath = (id) => (/^[a-f0-9]{16}$/.test(String(id)) ? path.join(dsDir(), `${id}.pdf`) : null);
function handleIpc() {
  ipcMain.handle('session:load', () => readJSONFile('session.json', null));
  ipcMain.handle('session:save', (_e, s) => (s && typeof s === 'object' ? writeJSONFile('session.json', s) : undefined));
  ipcMain.handle('library:load', () => readJSONFile('library.json', null));
  ipcMain.handle('library:save', (_e, s) => (s && typeof s === 'object' ? writeJSONFile('library.json', s) : undefined));
  ipcMain.handle('project:open', async (_e, p) => {
    let fp = typeof p === 'string' && p ? p : null;
    if (!fp) {
      const r = await dialog.showOpenDialog(win, { title: 'Open project', defaultPath: lastDir || app.getPath('documents'), properties: ['openFile'], filters: [{ name: 'Half-Bridge Simulator project', extensions: [PROJECT_EXT] }, { name: 'All files', extensions: ['*'] }] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true }; fp = r.filePaths[0];
    }
    try {
      const st = await fsp.stat(fp); if (st.size > 64e6) return { path: fp, error: 'The file is larger than 64 MB, so it is not a project file.' };
      const doc = tryParse(await fsp.readFile(fp, 'utf8')); if (!doc || doc.format !== PROJECT_FORMAT) return { path: fp, error: 'This is not a Half-Bridge Simulator project file.' };
      lastDir = path.dirname(fp); addRecent(fp); return { path: fp, doc, recent: settings.recent };
    } catch (e) { return { path: fp, error: e.code === 'ENOENT' ? 'The file no longer exists.' : e.message }; }
  });
  ipcMain.handle('project:save', async (_e, o) => {
    let fp = o && typeof o.path === 'string' && o.path ? o.path : null;
    if (!fp) {
      const sug = o && typeof o.suggest === 'string' ? o.suggest : 'Half-bridge design.hbsim';
      const r = await dialog.showSaveDialog(win, { title: 'Save project', defaultPath: path.isAbsolute(sug) ? sug : path.join(lastDir || app.getPath('documents'), safeName(sug)), filters: [{ name: 'Half-Bridge Simulator project', extensions: [PROJECT_EXT] }] });
      if (r.canceled || !r.filePath) return { canceled: true }; fp = r.filePath.toLowerCase().endsWith(`.${PROJECT_EXT}`) ? r.filePath : `${r.filePath}.${PROJECT_EXT}`;
    }
    try { await fsp.writeFile(fp, String(o.text), 'utf8'); lastDir = path.dirname(fp); addRecent(fp); return { path: fp, recent: settings.recent }; } catch (e) {
      await dialog.showMessageBox(win, { type: 'error', message: 'The project could not be saved.', detail: e.message, buttons: ['OK'] }); return { canceled: true, error: e.message };
    }
  });
  const saveFile = async (o, buf) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(lastDir || app.getPath('documents'), safeName(o && o.defaultName)), filters: Array.isArray(o && o.filters) ? o.filters : undefined });
    if (r.canceled || !r.filePath) return { canceled: true };
    try { await fsp.writeFile(r.filePath, buf); lastDir = path.dirname(r.filePath); return { path: r.filePath }; } catch (e) {
      await dialog.showMessageBox(win, { type: 'error', message: 'The file could not be saved.', detail: e.message, buttons: ['OK'] }); return { canceled: true, error: e.message };
    }
  };
  ipcMain.handle('file:saveText', (_e, o) => saveFile(o, Buffer.from(String((o && o.text) || ''), 'utf8')));
  ipcMain.handle('file:saveBinary', (_e, o) => saveFile(o, Buffer.from((o && o.data) || [])));
  ipcMain.handle('file:openText', async (_e, o) => {
    const r = await dialog.showOpenDialog(win, { defaultPath: lastDir || app.getPath('documents'), properties: ['openFile'], filters: Array.isArray(o && o.filters) ? o.filters : undefined });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    try { const st = await fsp.stat(r.filePaths[0]); if (st.size > 64e6) return { error: 'The file is larger than 64 MB.' }; lastDir = path.dirname(r.filePaths[0]); return { path: r.filePaths[0], text: await fsp.readFile(r.filePaths[0], 'utf8') }; } catch (e) { return { error: e.message }; }
  });
  /* datasheets: opened from anywhere, and a copy kept in the data folder so that the source of every value can be shown later */
  ipcMain.handle('datasheet:open', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Open MOSFET datasheet', defaultPath: lastDir || app.getPath('downloads'), properties: ['openFile'], filters: [{ name: 'PDF datasheet', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    try { const fp = r.filePaths[0], st = await fsp.stat(fp); if (st.size > 80e6) return { error: 'The file is larger than 80 MB.' }; lastDir = path.dirname(fp); return { files: [{ name: path.basename(fp), data: new Uint8Array(await fsp.readFile(fp)) }] }; } catch (e) { return { error: e.message }; }
  });
  ipcMain.handle('datasheet:store', async (_e, _name, data) => {
    const buf = Buffer.from(data || []); if (!buf.length || buf.length > 80e6) return null;
    const id = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16), p = dsPath(id);
    try { await fsp.mkdir(dsDir(), { recursive: true }); if (!fs.existsSync(p)) await fsp.writeFile(p, buf); return id; } catch (e) { return null; }
  });
  ipcMain.handle('datasheet:read', async (_e, id) => { const p = dsPath(id); if (!p) return null; try { return new Uint8Array(await fsp.readFile(p)); } catch (e) { return null; } });
  ipcMain.on('datasheet:show', (_e, id) => { const p = dsPath(id); if (p && fs.existsSync(p)) shell.openPath(p); });
  ipcMain.handle('dialog:ask', async (_e, o) => {
    const buttons = Array.isArray(o && o.buttons) && o.buttons.length ? o.buttons.map(String) : ['OK'];
    const r = await dialog.showMessageBox(win, { type: ['none', 'info', 'error', 'question', 'warning'].includes(o && o.type) ? o.type : 'question', message: String((o && o.message) || ''), detail: o && o.detail ? String(o.detail) : undefined, buttons, defaultId: Number.isInteger(o && o.defaultId) ? o.defaultId : 0, cancelId: Number.isInteger(o && o.cancelId) ? o.cancelId : buttons.length - 1, noLink: true });
    return r.response;
  });
  ipcMain.handle('settings:get', () => ({ theme: settings.theme, recent: settings.recent }));
  ipcMain.on('settings:theme', (_e, t) => { if (!['light', 'dark', 'system'].includes(t)) return; settings.theme = t; nativeTheme.themeSource = t; if (win) win.setBackgroundColor(back()); saveSettings(); });
  ipcMain.on('settings:clearRecent', () => { settings.recent = []; saveSettings(); try { app.clearRecentDocuments(); } catch (e) { /* ignore */ } });
  ipcMain.handle('app:info', () => ({ name: APP_NAME, version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, platform: { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }[process.platform] || process.platform, arch: process.arch, userData: app.getPath('userData') }));
  ipcMain.on('win:title', (_e, t) => setTitle(t));
  ipcMain.on('win:do', (_e, w) => { if (!win) return; const wc = win.webContents;
    if (w === 'fullscreen') win.setFullScreen(!win.isFullScreen()); else if (w === 'zoomIn') wc.setZoomLevel(Math.min(4, wc.getZoomLevel() + 0.5)); else if (w === 'zoomOut') wc.setZoomLevel(Math.max(-3, wc.getZoomLevel() - 0.5)); else if (w === 'zoomReset') wc.setZoomLevel(0); else if (w === 'devtools') wc.toggleDevTools(); });
  ipcMain.on('menu:set', (_e, m) => setMenu(m));
  ipcMain.on('clipboard:write', (_e, t) => clipboard.writeText(String(t)));
  ipcMain.on('shell:open', (_e, u) => openExternal(String(u)));
  ipcMain.on('app:dataFolder', () => shell.openPath(app.getPath('userData')));
  ipcMain.on('app:quit', () => app.quit());
  ipcMain.on('page:ready', () => { pageReady = true; if (pendingOpen) { const p = pendingOpen; pendingOpen = null; send('open', p); } });
}

/* ---------- start-up ---------- */
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv) => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); const f = projectArg(argv); if (f) send('open', f); });
  app.on('open-file', (e, p) => { e.preventDefault(); if (win && pageReady) send('open', p); else pendingOpen = p; });
  app.whenReady().then(() => {
    loadSettings(); nativeTheme.themeSource = settings.theme;
    protocol.handle('app', async (request) => {
      const u = new URL(request.url); if (u.host !== 'hb') return new Response('Not found', { status: 404 });
      let rel = decodeURIComponent(u.pathname); if (!rel || rel === '/') rel = '/index.html';
      const fp = path.normalize(path.join(APP_DIR, rel)); if (!fp.startsWith(APP_DIR + path.sep)) return new Response('Forbidden', { status: 403 });
      try { return new Response(await fsp.readFile(fp), { headers: { 'content-type': MIME[path.extname(fp).slice(1).toLowerCase()] || 'application/octet-stream', 'content-security-policy': CSP, 'cache-control': 'no-cache' } }); } catch (e) { return new Response('Not found', { status: 404 }); }
    });
    const ses = esession.defaultSession, own = /^(app:\/\/hb\/|blob:app:\/\/hb\/|data:|devtools:)/;
    ses.setSpellCheckerEnabled(false);
    ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !own.test(d.url) }));   // nothing leaves this computer
    const allow = new Set(['clipboard-sanitized-write']);
    ses.setPermissionRequestHandler((_wc, perm, cb) => cb(allow.has(perm))); ses.setPermissionCheckHandler((_wc, perm) => allow.has(perm));
    handleIpc(); setMenu([]); createWindow();
    app.on('activate', () => { if (!win) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
