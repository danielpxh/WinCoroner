'use strict';

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { app } = require('electron');

/**
 * Resolves the on-disk path to diag.ps1 in both dev and packaged builds.
 * In a packaged app the script lives under process.resourcesPath/scripts
 * (see extraResources in package.json); in dev it sits next to the source.
 */
function resolveScriptPath() {
  const packaged = path.join(process.resourcesPath || '', 'scripts', 'diag.ps1');
  if (process.resourcesPath && fs.existsSync(packaged)) {
    return packaged;
  }
  // dev fallback: <projectRoot>/scripts/diag.ps1
  return path.join(app.getAppPath(), 'scripts', 'diag.ps1');
}

/**
 * Pick a PowerShell executable. Prefer Windows PowerShell (always present on
 * Windows); fall back to PowerShell 7 (pwsh) if that's all that's available.
 */
function powershellExe() {
  return process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
}

/**
 * Run the diagnostic script and parse its JSON output.
 * @param {object} opts { rangeDays, onProgress }
 * @returns {Promise<object>} the parsed report object
 */
function runDiagnostics(opts = {}) {
  const rangeDays = Number.isFinite(opts.rangeDays) ? opts.rangeDays : 30;
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
  const scriptPath = resolveScriptPath();

  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(new Error('WinCoroner diagnostics require Windows. This OS is not supported for live scans.'));
      return;
    }
    if (!fs.existsSync(scriptPath)) {
      reject(new Error('Diagnostic script not found at: ' + scriptPath));
      return;
    }

    const args = [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy', 'Bypass',
      '-File', scriptPath,
      '-Days', String(rangeDays)
    ];

    onProgress({ stage: 'spawn', message: 'Launching PowerShell diagnostic engine…' });

    let stdout = '';
    let stderr = '';
    let child;
    try {
      child = spawn(powershellExe(), args, { windowsHide: true });
    } catch (err) {
      reject(new Error('Failed to launch PowerShell: ' + err.message));
      return;
    }

    const timeout = setTimeout(() => {
      onProgress({ stage: 'timeout', message: 'Diagnostics taking longer than expected…' });
    }, 25000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
      onProgress({ stage: 'collecting', message: 'Collecting event logs and hardware data…' });
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      clearTimeout(timeout);
      reject(new Error('PowerShell process error: ' + err.message));
    });

    child.on('close', (code) => {
      clearTimeout(timeout);
      onProgress({ stage: 'parsing', message: 'Parsing diagnostic results…' });

      const trimmed = stdout.trim();
      if (!trimmed) {
        reject(new Error(
          'Diagnostics produced no output.' +
          (stderr ? ('\n\nPowerShell said:\n' + stderr.trim()) : '') +
          (code !== 0 ? ('\n\nExit code: ' + code) : '')
        ));
        return;
      }

      try {
        // diag.ps1 emits one compressed JSON object. Guard against any
        // stray leading/trailing noise by extracting the outer braces.
        const start = trimmed.indexOf('{');
        const end = trimmed.lastIndexOf('}');
        const jsonText = (start >= 0 && end > start) ? trimmed.slice(start, end + 1) : trimmed;
        const report = JSON.parse(jsonText);
        resolve(report);
      } catch (err) {
        reject(new Error(
          'Could not parse diagnostic output as JSON: ' + err.message +
          '\n\nFirst 500 chars of output:\n' + trimmed.slice(0, 500)
        ));
      }
    });
  });
}

module.exports = { runDiagnostics, resolveScriptPath };
