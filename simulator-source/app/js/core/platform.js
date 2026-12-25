/* What the program can ask of its surroundings. In the desktop program this is window.desktop (preload.js); in a web page
   it is web.js. Everything else in the program is the same for both. */
import { web } from './web.js';
const D = window.desktop || null;
export const desktop = !!D, os = D ? D.platform : /Mac|iPhone|iPad/.test(navigator.platform) ? 'darwin' : 'win32', mac = os === 'darwin', nativeMenu = desktop && mac;
export const platform = !D ? web : {
  boot: (start) => { start(); }, connect: async () => false, hurry: () => {}, storage: () => 'desktop', projects: () => [],
  loadSession: () => D.loadSession(), saveSession: (s, _sig, first) => (first ? Promise.resolve() : D.saveSession(s)), loadLibrary: () => D.loadLibrary(), saveLibrary: (l) => D.saveLibrary(l),
  openProject: (p) => D.openProject(p || null), saveProject: (o) => D.saveProject(o), saveText: (o) => D.saveText(o), saveBinary: (o) => D.saveBinary(o), openText: (o) => D.openText(o),
  openDatasheets: () => D.openDatasheets(), storeDatasheet: (name, data) => D.storeDatasheet(name, data), readDatasheet: (id) => D.readDatasheet(id), openDatasheetFile: (id) => D.openDatasheetFile(id),
  ask: (o) => D.ask(o), settings: () => D.getSettings(), setTheme: (t) => D.setTheme(t), clearRecent: () => D.clearRecent(), appInfo: () => D.appInfo(), setTitle: (t) => D.setTitle(t),
  setMenu: (m) => { if (D.setMenu) D.setMenu(m); }, onMenu: (f) => D.onMenu(f), copyText: async (t) => { D.copyText(t); return true; }, openExternal: (u) => D.openExternal(u), openDataFolder: () => D.openDataFolder(),
  window: (what) => { if (D.window) D.window(what); }, ready: () => D.pageReady(), quit: () => D.quit(),
};
/* where a saved file went, in words */
export const savedTo = (r) => (desktop ? `Saved to <b>${escName(r.path)}</b>.` : `<b>${escName(r.path)}</b> is in your downloads.`);
const escName = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* a link to another site: the desktop program opens it in the browser itself, a page uses an ordinary link */
export const ext = (url, label) => (desktop ? `<a data-ext="${escName(url)}">${label}</a>` : `<a href="${/^https:\/\//.test(url) ? escName(url) : '#'}" target="_blank" rel="noopener noreferrer">${label}</a>`);
