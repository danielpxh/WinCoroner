'use strict';

const { app, BrowserWindow, ipcMain, shell, Tray, Menu, nativeImage, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

const { Store } = require('./store');
const { runDiagnostics } = require('./diagnostics');
const { writeReports } = require('./report');
const { Scheduler } = require('./scheduler');

const isDev = process.argv.includes('--dev');

/**
 * Resolve a bundled build asset (icon, etc.) in both dev and packaged builds.
 * In dev the files live in <appPath>/build; when packaged they sit alongside
 * the app resources.
 */
function assetPath(file) {
  const candidates = [
    path.join(app.getAppPath(), 'build', file),
    path.join(process.resourcesPath || '', 'build', file),
    path.join(__dirname, '..', 'build', file)
  ];
  for (const c of candidates) {
    try { if (c && fs.existsSync(c)) return c; } catch (_) { /* ignore */ }
  }
  return candidates[0];
}

let mainWindow = null;
let tray = null;
let store = null;
let scheduler = null;
let runInProgress = false;

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function log(message) {
  const line = `[${new Date().toLocaleTimeString()}] ${message}`;
  console.log(line);
  send('log', line);
}

/**
 * Core run routine, shared by manual (UI) and scheduled (auto) triggers.
 * Returns the history entry it created.
 */
async function performRun(trigger) {
  if (runInProgress) {
    throw new Error('A diagnostic run is already in progress.');
  }
  runInProgress = true;
  send('run:state', { running: true, trigger });
  log(`Starting diagnostic run (${trigger})…`);

  try {
    const settings = store.getSettings();
    const report = await runDiagnostics({
      rangeDays: settings.rangeDays,
      onProgress: (p) => send('run:progress', p)
    });

    log('Diagnostics complete. Writing reports…');
    const files = writeReports(settings.exportDir, report);
    log(`Reports written to ${files.dir}`);

    const entry = {
      id: files.slug,
      at: report.generatedAt,
      trigger,
      verdict: report.verdict,
      summary: report.summary,
      files
    };
    store.addHistory(entry);

    send('run:done', { report, entry });
    scheduler.refresh();
    return entry;
  } catch (err) {
    log('Run failed: ' + (err && err.message ? err.message : String(err)));
    send('run:error', { message: err && err.message ? err.message : String(err) });
    throw err;
  } finally {
    runInProgress = false;
    send('run:state', { running: false, trigger });
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 940,
    minHeight: 640,
    backgroundColor: '#0a0c10',
    show: false,
    title: 'WinCoroner',
    icon: assetPath('icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  // Open maximized (fills the screen) on launch. The width/height above
  // become the restore size if the user un-maximizes.
  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize();
    mainWindow.show();
  });

  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  // Keep running in tray on close instead of quitting.
  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function trayIcon() {
  // Use the branded tray PNG; fall back to the ICO, then to an empty image.
  let img = nativeImage.createFromPath(assetPath('tray.png'));
  if (img.isEmpty()) img = nativeImage.createFromPath(assetPath('icon.ico'));
  if (!img.isEmpty()) img = img.resize({ width: 16, height: 16 });
  return img;
}

function createTray() {
  try {
    tray = new Tray(trayIcon());
  } catch (_) {
    return; // tray is optional
  }
  const menu = Menu.buildFromTemplate([
    { label: 'Open WinCoroner', click: () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } } },
    {
      label: 'Run Scan Now',
      click: () => { performRun('tray').catch(() => {}); }
    },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.isQuitting = true; app.quit(); } }
  ]);
  tray.setToolTip('WinCoroner — system diagnostics');
  tray.setContextMenu(menu);
  tray.on('double-click', () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } });
}

// ── IPC handlers ────────────────────────────────────────────────────────
function registerIpc() {
  ipcMain.handle('settings:get', () => store.getSettings());

  ipcMain.handle('settings:set', (_e, patch) => {
    const next = store.setSettings(patch || {});
    scheduler.refresh();
    return next;
  });

  ipcMain.handle('history:get', () => store.getHistory());
  ipcMain.handle('history:clear', () => store.clearHistory());

  ipcMain.handle('run:start', async () => {
    const entry = await performRun('manual');
    return entry;
  });

  ipcMain.handle('scheduler:next', () => scheduler.getNextFireAt());

  ipcMain.handle('report:load', (_e, jsonPath) => {
    try {
      const raw = fs.readFileSync(jsonPath, 'utf8');
      return JSON.parse(raw);
    } catch (err) {
      throw new Error('Could not load report: ' + err.message);
    }
  });

  ipcMain.handle('open:path', async (_e, target) => {
    if (!target) return false;
    const err = await shell.openPath(target);
    if (err) {
      // openPath returns an error string on failure
      shell.showItemInFolder(target);
    }
    return true;
  });

  ipcMain.handle('open:folder', async (_e, target) => {
    if (target && fs.existsSync(target)) {
      await shell.openPath(target);
      return true;
    }
    return false;
  });

  ipcMain.handle('export:choose', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose where WinCoroner saves reports',
      properties: ['openDirectory', 'createDirectory']
    });
    if (res.canceled || !res.filePaths.length) return null;
    const next = store.setSettings({ exportDir: res.filePaths[0] });
    return next;
  });

  ipcMain.handle('platform:info', () => ({
    platform: process.platform,
    supported: process.platform === 'win32'
  }));
}

// ── App lifecycle ─────────────────────────────────────────────────────────
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    store = new Store();

    scheduler = new Scheduler({
      getSettings: () => store.getSettings(),
      onFire: () => performRun('scheduled'),
      onLog: (m) => log(m)
    });

    registerIpc();
    createWindow();
    createTray();
    scheduler.start();

    const settings = store.getSettings();
    if (settings.runOnLaunch) {
      setTimeout(() => performRun('launch').catch(() => {}), 2500);
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else if (mainWindow) mainWindow.show();
    });
  });

  app.on('before-quit', () => { app.isQuitting = true; });

  app.on('window-all-closed', () => {
    // Stay alive in the tray on Windows/Linux; only quit explicitly.
    if (process.platform === 'darwin') return;
  });
}
