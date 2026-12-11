const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const os = require('os');
const { createStore, IMG } = require('./store');
const { createShare } = require('./share');

const dir = process.env.WEBBING_DIR || path.join(os.homedir(), 'Webbing');
const store = createStore(dir);
let win;
const share = createShare(store, path.join(app.getPath('userData'), 'bin'));

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function create() {
  win = new BrowserWindow({
    width: 1100, height: 760, title: 'webbing', backgroundColor: '#ffffff',
    show: !process.env.WEBBING_E2E,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

ipcMain.handle('list', () => store.list());
ipcMain.handle('add', (_e, bytes, ext, title) => store.add(bytes, ext, title));
ipcMain.handle('update', (_e, id, patch) => store.update(id, patch));
ipcMain.handle('remove', (_e, id) => store.remove(id));
ipcMain.handle('share:start', () => share.start());
ipcMain.handle('share:stop', () => share.stop());
ipcMain.handle('folder', () => shell.openPath(dir));
ipcMain.handle('pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: '画像', extensions: [...IMG] }],
  });
  if (r.canceled) return [];
  const fs = require('fs');
  return r.filePaths.map(f => store.add(fs.readFileSync(f), path.extname(f), path.basename(f, path.extname(f))));
});

app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => share.stop());
