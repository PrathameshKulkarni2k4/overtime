# Overtime — release notes

The full notes for the current release are in [RELEASE.md](../RELEASE.md). This page is the short
version: one row per release, with the milestone and the number that changed.

| Version | Milestone | Date | What shipped |
|---|---|---|---|
| v1.0 | M5 — the finish | 1 January 2027 | the documentation set: `README.md`, `RELEASE.md`, `docs/release-notes.md`, `docs/play.md`. No gameplay, art, audio or test code changed. |
| v0.5.1 | M4 fix | 31 December 2026 | exposure 1 to 1.5, lamp intensity 45 to 160 cd, ambient occlusion 0.9 to 0.55, vignette 15 to 10 percent, adaptive boot quality, tiling textures |
| v0.5.0 | M4 — the look | 31 December 2026 | render pipeline and post chain, 8 materials and generated textures, 14 props, 11 effects, 3 quality presets |
| v0.4.0 | M3 — the feel | 31 December 2026 | 13 synthesised sounds, the torch and 2 spare batteries, hiding spots, escalation 8 waypoints to 3, pause and 9 options |
| v0.3.0 | M2 — the night | 31 December 2026 | floors 1 to 5, the lift, keycard levels 1 to 5, the five tasks in order, two endings, the rearrangement rule |
| v0.2.0 | M1 — the printer task | 31 December 2026 | hold-E interact, the 4 s printer job at 14 m, filing at the terminal, the email panel, the caught reset |
| v0.1.0 | M0 — grey-box | 31 December 2026 | floor 1, movement, grid collision, the noise field, the Manager, the 8:14 pm clock, the HUD, 15 tests |

Dates before v1.0 come from the project charter (started 31 December 2026) and the timestamps on
the files in this tree; no per-milestone release date is recorded in the repository.

## Where the build stands at v1.0

- 379 tests in 20 files, all passing (`npm test`, 2027-01-01).
- Production build: 706.65 kB of JS, 183.04 kB gzipped; the budget is 1.5 MB gzipped.
- Live at https://prathameshkulkarni2k4.github.io/overtime/, deployed from `main` by
  `.github/workflows/deploy.yml`.

## Known limitations at v1.0

Props have no collision, the difficulty setting is stored but no gameplay module reads it, quality
is set by a URL parameter only, and the 4 percent film grain is heavy in dark corners. Each one is
written out, with the file it lives in, under Known limitations in [RELEASE.md](../RELEASE.md).

## A note on the version number

`package.json` still reads `0.5.1`, and the HUD build stamp takes its version from that file. The
v1.0 in these notes is the milestone release number; M5 changed only documentation, so the version
field was left as it was.
