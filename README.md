# WinCoroner

A Windows desktop app that runs every day, diagnoses blue-screen crashes and hardware faults, and writes reports you can actually read.

It reads the machine it runs on: BSOD events, minidumps, disk and memory health, driver problems, and the noisy corners of the event log. Then it boils all that down to a verdict (Healthy, Needs attention, or Critical) and a short list of findings in plain English. Nothing leaves your PC, and it never touches a thing: it only reads.

The name is the idea. When something crashes, WinCoroner does the post-mortem.

## What it looks at

The scan is a single PowerShell script, `scripts/diag.ps1`, that talks to WMI/CIM and the event log and prints one JSON blob. The app runs it and renders the result. It covers:

- Blue-screen crashes: BugCheck events (ID 1001), their stop codes, and the dump files they left behind
- Which stop code shows up most often
- Minidumps sitting in `C:\Windows\Minidump`
- Kernel-Power dirty shutdowns (ID 41) — the hard freezes and power cuts
- WHEA errors, i.e. the CPU/PCIe/memory complaining at the hardware level
- Critical and error entries from the System and Application logs
- Disk SMART status, devices Windows flags as broken, and recently added third-party drivers
- Installed RAM, the reliability score, and a basic system summary

## Running it daily

Set a time in **Settings** and WinCoroner runs itself once a day. If the PC was off or the app was closed when that time came around, it catches up on the next launch instead of silently skipping the day. It stays in the system tray so the schedule keeps ticking without a window open.

## Reports

Every run drops a folder in `%APPDATA%\WinCoroner\reports\` named by timestamp. You get four files:

- `report.html` — a self-contained page you can open in any browser or hand to someone
- `report.json` — everything the scan collected, structured
- `bsod_events.csv` and `critical_events.csv` — for spreadsheets or scripts

Point it somewhere else under **Settings → Reports → Export folder** if you prefer. Past runs live in the **History** tab, where you can reopen the HTML, load a run back into the app, or jump straight to its folder.

## What you need

- Windows 10 or 11 — the scan uses Windows PowerShell and WMI/CIM, so this is Windows-only.
- [Node.js](https://nodejs.org/) 18+ and npm, if you're running from source or building the installer.

Running the app as Administrator gets you fuller driver and event detail in a couple of spots. It works fine without it; you just see slightly less in those areas.

## From source

```powershell
npm install
npm start
```

`npm run dev` does the same thing with DevTools open.

## Building the .exe

```powershell
npm install
npm run build
```

You'll find two things in `dist/`: an installer (`WinCoroner Setup <version>.exe`) and a one-file portable build (`WinCoroner <version>.exe`). Both carry the app icon. `npm run build:portable` makes just the portable one; `npm run pack` produces an unpacked folder for quick testing.

A note on the build config: `signAndEditExecutable` is set to `false` in `package.json`. That's deliberate. With it on, electron-builder downloads a code-signing bundle whose archive contains macOS symlinks, and extracting those on Windows needs Administrator or Developer Mode — otherwise the build dies with "A required privilege is not held by the client." Turning it off skips signing entirely (fine for personal use) and lets the build run on a normal account. The trade-off: the intermediate `dist/win-unpacked/WinCoroner.exe` keeps the default Electron icon. The installer and portable builds you actually ship are unaffected. If you want signing and that unpacked icon, turn on Windows Developer Mode (Settings → Privacy & security → For developers) and flip the setting back.

Since the app isn't code-signed, Windows SmartScreen may warn the first time someone runs it. That's normal for any unsigned app — click **More info → Run anyway**.

## Layout

```
WinCoroner/
├── package.json            Electron + electron-builder config
├── scripts/diag.ps1        the PowerShell scan (prints JSON)
├── electron/
│   ├── main.js             window, tray, scheduling, running the scan
│   ├── preload.js          the locked-down bridge to the UI
│   ├── diagnostics.js      runs PowerShell, parses its JSON
│   ├── report.js           builds the HTML/JSON/CSV reports
│   ├── scheduler.js        the daily timer, with catch-up
│   └── store.js            settings and run history on disk
└── renderer/
    ├── index.html          the UI
    ├── styles.css          the dark carbon theme
    └── app.js              the UI logic
```

## A few things worth knowing

WinCoroner is read-only. The scan reads logs and status and nothing more — it won't run `sfc`, `DISM`, `chkdsk`, Driver Verifier, or any other repair. Those are deliberately left for you to run yourself, on purpose, in an elevated terminal. And everything stays on your machine; the app has no network calls and uploads nothing.
