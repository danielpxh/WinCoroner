'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

/**
 * Tiny JSON-file persistence for settings and run history.
 * Stored in the per-user app data directory so it survives reinstalls
 * and never needs write access to Program Files.
 */

const DEFAULT_SETTINGS = {
  rangeDays: 30,
  autoRun: {
    enabled: true,
    // 24h clock, local time, format "HH:mm"
    time: '09:00'
  },
  exportDir: null, // resolved lazily to <userData>/reports
  lastRunAt: null,
  runOnLaunch: false,
  display: {
    // how the window presents on launch: 'maximized' | 'windowed' | 'fullscreen' | 'borderless'
    mode: 'maximized',
    // windowed-mode size in logical pixels; also the restore size for other modes
    width: 1240,
    height: 820
  }
};

// Resolution presets offered in the UI (windowed mode).
const RESOLUTIONS = [
  { label: '1280 × 800', width: 1280, height: 800 },
  { label: '1366 × 768', width: 1366, height: 768 },
  { label: '1600 × 900', width: 1600, height: 900 },
  { label: '1920 × 1080', width: 1920, height: 1080 },
  { label: '2560 × 1440', width: 2560, height: 1440 }
];

class Store {
  constructor() {
    this.dir = app.getPath('userData');
    this.settingsPath = path.join(this.dir, 'settings.json');
    this.historyPath = path.join(this.dir, 'history.json');
    this._settings = this._readJson(this.settingsPath, DEFAULT_SETTINGS);
    // merge in any newly-added defaults (deep for nested blocks)
    this._settings = Object.assign({}, DEFAULT_SETTINGS, this._settings);
    this._settings.autoRun = Object.assign({}, DEFAULT_SETTINGS.autoRun, this._settings.autoRun);
    this._settings.display = Object.assign({}, DEFAULT_SETTINGS.display, this._settings.display);
    if (!this._settings.exportDir) {
      this._settings.exportDir = path.join(this.dir, 'reports');
    }
    this._history = this._readJson(this.historyPath, []);
    this._ensureDir(this._settings.exportDir);
  }

  _ensureDir(p) {
    try {
      fs.mkdirSync(p, { recursive: true });
    } catch (_) {
      /* ignore */
    }
  }

  _readJson(file, fallback) {
    try {
      const raw = fs.readFileSync(file, 'utf8');
      return JSON.parse(raw);
    } catch (_) {
      return JSON.parse(JSON.stringify(fallback));
    }
  }

  _writeJson(file, data) {
    try {
      fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
      return true;
    } catch (err) {
      console.error('Store write failed:', file, err);
      return false;
    }
  }

  getSettings() {
    return JSON.parse(JSON.stringify(this._settings));
  }

  setSettings(patch) {
    patch = patch || {};
    const merged = Object.assign({}, this._settings, patch);
    // deep-merge nested blocks so a partial patch doesn't wipe sibling keys
    if (patch.autoRun) merged.autoRun = Object.assign({}, this._settings.autoRun, patch.autoRun);
    if (patch.display) merged.display = Object.assign({}, this._settings.display, patch.display);
    this._settings = merged;
    if (!this._settings.exportDir) {
      this._settings.exportDir = path.join(this.dir, 'reports');
    }
    this._ensureDir(this._settings.exportDir);
    this._writeJson(this.settingsPath, this._settings);
    return this.getSettings();
  }

  getHistory() {
    return JSON.parse(JSON.stringify(this._history));
  }

  /**
   * Record a completed run. Keeps the newest 200 entries.
   * @param {object} entry { id, at, verdict, summary, files }
   */
  addHistory(entry) {
    this._history.unshift(entry);
    if (this._history.length > 200) {
      this._history = this._history.slice(0, 200);
    }
    this._writeJson(this.historyPath, this._history);
    this._settings.lastRunAt = entry.at;
    this._writeJson(this.settingsPath, this._settings);
    return this.getHistory();
  }

  clearHistory() {
    this._history = [];
    this._writeJson(this.historyPath, this._history);
    return [];
  }
}

module.exports = { Store, DEFAULT_SETTINGS, RESOLUTIONS };
