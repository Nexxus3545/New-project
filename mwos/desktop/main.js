const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { pathToFileURL } = require('node:url');
const { requestApi } = require('./apiTransport.cjs');

const rendererPath = path.join(__dirname, 'renderer', 'index.html');
const rendererUrl = pathToFileURL(rendererPath).href;
const localDemo = app.commandLine.hasSwitch('local-demo');
const expectedUrl = localDemo ? `${rendererUrl}?mode=demo` : rendererUrl;
let desktopWindow;

const createWindow = () => {
  desktopWindow = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 980,
    minHeight: 640,
    title: 'TMC Copino MWOS Desktop',
    backgroundColor: '#f7edf0',
    icon: path.join(__dirname, 'assets', 'tmc-copino-logo.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  desktopWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  desktopWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  desktopWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  desktopWindow.loadFile(rendererPath, { query: localDemo ? { mode: 'demo' } : {} });
};

app.whenReady().then(() => {
  ipcMain.handle('mwos:api', (event, request) => {
    const source = event.senderFrame;
    if (event.sender !== desktopWindow?.webContents || source?.parent || source?.url !== expectedUrl) {
      throw new Error('The MWOS API is available only in the desktop workspace.');
    }
    return requestApi(request, localDemo);
  });
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => app.quit());
