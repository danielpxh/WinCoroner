# Changelog

All notable changes to WinCoroner are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project uses [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`.

- **MAJOR** — a breaking change: the report schema changes incompatibly, settings/history on disk stop loading, or the CLI/build contract changes in a way that forces users to adjust.
- **MINOR** — a new feature that stays backward compatible (a new probe, a new screen, a new setting).
- **PATCH** — a bug fix, docs, or styling with no change to behavior or data.

## [Unreleased]

Nothing yet.

## [1.4.1] - 2026-12-04

### Added
- GitHub Actions release workflow: pushing a `vX.Y.Z` tag now builds the Windows installer and portable exe on a runner and publishes a GitHub Release with the binaries attached and notes pulled from the changelog. Can also be run by hand to backfill existing tags.
- `scripts/changelog-section.js` helper to extract a version's notes from `CHANGELOG.md`.

### Changed
- CHANGELOG compare/release links now point at the real repository.

## [1.4.0] - 2026-12-03

### Added
- Branded loading splash on launch that shows the version and dismisses once the main window is ready.
- Version number displayed in the window titlebar (and on the splash).
- Display settings: choose Borderless, Maximized, Windowed, or Fullscreen, plus a windowed resolution preset. Changes apply instantly and persist.

### Changed
- The main window is now frameless (borderless) with a custom titlebar — drag region plus minimize, maximize/restore, and close controls — for a cleaner, more professional look. The maximize glyph reflects the real window state.

## [1.3.0] - 2026-12-03

### Added
- The main window now opens maximized on launch, filling the screen. The previous 1240×820 size becomes the restore size when un-maximized.

## [1.2.0] - 2026-12-03

### Changed
- Action buttons now use Title Case ("Open Report", "View In App", "Run Scan Now", "Save Settings", "Clear", "Clear All", "Reports Folder"), in the window and the tray menu.

## [1.1.1] - 2026-12-02

### Changed
- Rewrote the README in plainer language and documented the `signAndEditExecutable: false` build setting and the winCodeSign symlink issue it works around.

## [1.1.0] - 2026-12-02

### Added
- Custom application icon (the ⟡ brand mark) with transparent corners, embedded in the window, tray, installer, and portable executable.
- Theme-matched scrollbars across the app and the exported HTML report.

### Fixed
- `npm run build` failing on a standard (non-admin) account. Disabled executable signing/editing so electron-builder no longer needs to extract the symlink-containing winCodeSign bundle.

## [1.0.0] - 2026-12-01

### Added
- First working release: an Electron desktop app that scans Windows for BSOD and system-health problems and exports reports.
- PowerShell diagnostic engine (`scripts/diag.ps1`) covering BugCheck (BSOD) events, stop-code frequency, minidumps, Kernel-Power dirty shutdowns, WHEA hardware errors, critical/error events, disk SMART health, problem devices, third-party drivers, RAM modules, reliability score, and a system summary.
- Daily auto-run scheduler with catch-up when the app was closed past the scheduled time; runs in the system tray.
- Report export per run: standalone `report.html`, full `report.json`, and `bsod_events.csv` / `critical_events.csv`.
- Per-run verdict (Healthy / Needs attention / Critical) with plain-language findings.
- Dark carbon UI with run history and settings.
- Windows packaging via electron-builder (NSIS installer + portable `.exe`).

[Unreleased]: https://github.com/danielpxh/WinCoroner/compare/v1.4.1...HEAD
[1.4.1]: https://github.com/danielpxh/WinCoroner/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/danielpxh/WinCoroner/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/danielpxh/WinCoroner/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/danielpxh/WinCoroner/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/danielpxh/WinCoroner/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/danielpxh/WinCoroner/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/danielpxh/WinCoroner/releases/tag/v1.0.0
