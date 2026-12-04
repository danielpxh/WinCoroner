# Versioning & release process

WinCoroner uses [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`.

## Which number to bump

| Change | Bump | Example |
|---|---|---|
| Breaking change — report schema changes incompatibly, saved settings/history stop loading, build or CLI contract changes | **MAJOR** | 1.3.0 → 2.0.0 |
| New feature, backward compatible — a new probe, screen, or setting | **MINOR** | 1.3.0 → 1.4.0 |
| Bug fix, docs, or styling only; no behavior or data change | **PATCH** | 1.3.0 → 1.3.1 |

When the report JSON gains a field, raise `schemaVersion` in `scripts/diag.ps1`. Adding a field is backward compatible (MINOR). Renaming or removing one, or changing its meaning, is breaking (MAJOR).

## Steps for every release

1. Make and commit the actual changes.
2. Move the entries from `## [Unreleased]` in `CHANGELOG.md` into a new version heading with today's date, grouped under **Added / Changed / Fixed / Removed**, and update the compare links at the bottom.
3. Set the matching version in `package.json`.
4. Commit those two files together:
   ```powershell
   git add CHANGELOG.md package.json
   git commit -m "Release vX.Y.Z"
   ```
5. Tag the release (annotated tags only — they carry a message and date):
   ```powershell
   git tag -a vX.Y.Z -m "vX.Y.Z - one-line summary"
   ```
6. Push the commit and the tag:
   ```powershell
   git push origin main
   git push origin vX.Y.Z      # or: git push origin --tags
   ```

That's it. Pushing the `vX.Y.Z` tag triggers the **Release** workflow
(`.github/workflows/release.yml`), which builds the Windows installer and
portable exe on a GitHub runner, reads the notes for that version out of
`CHANGELOG.md`, and publishes a GitHub Release with the binaries attached.
Make sure the CHANGELOG entry is in the tagged commit so the notes are correct.

### Releasing an existing tag by hand

To (re)publish a tag that's already pushed — e.g. to backfill old versions —
run the workflow manually: GitHub → **Actions** → **Release** → **Run workflow**,
and enter the tag (e.g. `v1.3.0`). The workflow pulls the release tooling and
changelog from `main`, so it works even for tags created before this setup.

## For a MAJOR release

Do everything above, plus:

- Add a **Migration** note in the CHANGELOG under the new version explaining what breaks and what the user must do (e.g. "delete `%APPDATA%\WinCoroner\history.json`" or "regenerate reports").
- If the report schema changed, bump `schemaVersion` and make `report.js` / the UI tolerate older report files when loading history, or state clearly that old reports won't reload.
- Call out the break in the release tag message and the first line of the CHANGELOG entry.

## Handy commands

```powershell
git tag -n1 --sort=version:refname   # list versions with their messages
git describe --tags                  # what version is this working tree at
git show vX.Y.Z                      # what a given release contains
```
