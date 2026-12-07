const { app, BrowserWindow, dialog, Menu, nativeTheme } = require('electron');
const path = require('node:path');
const { productName } = require('../package.json');
const { installPhotoPicker } = require('./photo-picker.cjs');

const isMac = process.platform === 'darwin';
const page = path.join(__dirname, '../dist/index.html');
function titleBarOverlay() {
  return { height: 52, color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#efefed' : '#18191c' };
}

function openWorkspace() {
  const window = new BrowserWindow({
    title: productName,
    width: 1280,
    height: 850,
    minWidth: 640,
    minHeight: 480,
    show: false,
    autoHideMenuBar: true,
    ...(isMac
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 19 } }
      : { titleBarStyle: 'hidden', titleBarOverlay: titleBarOverlay() }),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1c1c' : '#f9f9fa',
    webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      ...(isMac && { preload: path.join(__dirname, 'preload.cjs') }),
    },
  });
  if (!isMac) {
    const updateOverlay = () => window.setTitleBarOverlay(titleBarOverlay());
    nativeTheme.on('updated', updateOverlay);
    window.once('closed', () => nativeTheme.off('updated', updateOverlay));
  }
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  if (isMac) installPhotoPicker(window, dialog, page);
  window.once('ready-to-show', () => window.show());
  void window.loadFile(page, { query: { titlebar: isMac ? 'mac' : 'overlay' } });
}

app.setName(productName);
async function start() {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window) {
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    } else if (app.isReady()) openWorkspace();
  });
  await app.whenReady();
  const menu = process.platform === 'darwin'
    ? [{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]
    : [{ role: 'editMenu' }, { role: 'windowMenu' }];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
  openWorkspace();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openWorkspace();
  });
}
void start();
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
