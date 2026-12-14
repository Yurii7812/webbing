const { app, BrowserWindow, shell, session, ipcMain } = require('electron');
const path = require('path');
const { ShareServer } = require('./src/share-server');
let share = null;
ipcMain.handle('share:start', (e, state) => {
  share ??= new ShareServer(path.join(app.getPath('userData'), 'bin'), path.join(__dirname, 'dist'));
  // トンネルが止まって作り直したら、画面に新しい招待を知らせる
  const wc = e.sender;
  share.onChange = info => { if (!wc.isDestroyed()) wc.send('share:changed', info); };
  return share.start(state);
});
ipcMain.handle('share:info', () => share?.current() ?? null);
ipcMain.handle('share:stop', async () => { if (share) { const s = share; share = null; await s.stop(); } });
app.on('before-quit', () => { share?.stop(); });
function create() {
  const win = new BrowserWindow({
    width: 1200, height: 800, backgroundColor: '#f6f6f4', title: 'webbing',
    icon: path.join(__dirname, 'assets', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.maximize(); // 開くときは最大化
  win.loadFile(path.join(__dirname, 'dist', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
}
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'media' || perm === 'clipboard-sanitized-write'));
  create();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) create(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
