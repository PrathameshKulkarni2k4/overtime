# Overtime — M5 accessibility audit

**Build audited:** v0.5.1, built 2026-12-31 18:34 UTC (`npm run build`, `dist/` served from `/overtime/`)
**Auditor:** accessibility-reviewer
**Method:** source read of `src/ui/*`, `index.html`, `src/styles.css`; `npm test` (379/379); `npm run build` (ok, 183 kB gzip JS); headless Chromium 1280x720 driving the built `dist/` bundle — keyboard events, hit tests and pixel sampling of the rendered frame.
**Owner of the fixes:** ui-engineer (contrast, focus, markup); gameplay-engineer for the three settings with no consumer.

Nine settings are in the options panel. Everything below is measured on the built bundle, not on the source alone.

---

## 1. The nine settings — is each one read?

`SETTINGS_SPEC` is `src/ui/Settings.js:39-119`. A setting is *read* when some module outside `Settings.js` / `OptionsPanel.js` / `strings.js` consumes it.

| # | Setting | Read by | Verdict |
|---|---|---|---|
| 1 | `mouseSensitivity` | `src/core/Game.js:507` (`settings.get('mouseSensitivity') / CONFIG.player.mouseSensitivity`, applied to yaw/pitch each frame) | **PASS** — consumed |
| 2 | `invertY` | `src/core/Game.js:508` (sign flip on pitch) | **PASS** — consumed |
| 3 | `fov` | `src/core/Game.js:138` (boot) and `:659-662` (`applySetting` on change, with `updateProjectionMatrix()`) | **PASS** — consumed; measured 72° → 73° live when the slider moved |
| 4 | `headBob` | nothing | **FAIL** — stored, never read; no head bob exists in `src/player/Player.js` to scale. The 0–100 % slider does nothing (A-04) |
| 5 | `reduceFlicker` | `src/ui/OptionsPanel.js:120` writes `body.dataset.reduceFlicker`; nothing reads it | **FAIL** — a DOM flag with no consumer. `src/systems/Lighting.js:52-58` applies the flicker unconditionally (A-05) |
| 6 | `subtitles` | `src/ui/Hud.js:132` (gate on `subtitle()`), `:82-84` (clears the line when switched off), `src/ui/OptionsPanel.js:119` | **PASS** — consumed and turns the line off |
| 7 | `hudScale` | `src/ui/OptionsPanel.js:108-115` → CSS var `--hud-scale`, consumed by `src/styles.css:9` | **PARTIAL** — scales the HUD only. Measured: `#hud` 14 px → 19.6 px at 140 %, `#subtitle` stays 14 px (A-06) |
| 8 | `holdToInteract` | nothing | **FAIL** — stored, never read. `src/core/Game.js:537-546` always uses hold (`holding = eDown`); the "Toggle" choice has no effect (A-03) |
| 9 | `difficulty` | nothing | **FAIL** — stored, never read. No gameplay number anywhere reads `difficulty`; "Assisted" and "Overtime" play identically to "Standard" (A-02) |

**Score: 4 pass, 1 partial, 4 fail.** Every option is a setting and none is a separate mode, so the design book's "a setting, never a mode" rule holds — but four of the nine are stored and never consumed, which the book's own accessibility list implies they must be.

Also worth a row: the quality preset is read from the store at `src/render/presets.js:75` and `src/render/adaptive.js:147` (`settings.get('quality')`), but `SETTINGS_SPEC` has no `quality` key, so that read always returns `undefined` and the preset can only be set by `?quality=` in the URL. There is no option for it (A-15).

---

## 2. Contrast

Method: WCAG relative-luminance ratio. Static surfaces are composited from the actual `rgba()` layers in `src/styles.css` over the page background `#05070a`. HUD text has no backdrop of its own, so it was measured against the **rendered frame**: the HUD was hidden, the same camera frame was captured, and the pixels behind each HUD element were sampled (`shot_nohud.png`, 1280x720).

### 2a. Static surfaces — all pass

| Element | Rule | Foreground | Effective background | Ratio |
|---|---|---|---|---|
| HUD top strip | `.hud-top` | `#9aa5b1` | `#05070a` | 8.06 |
| HUD clock | `#clock` | `#d8dee9` | `#05070a` | 14.93 |
| HUD keycard | `#keycard` | `#e0a33c` | `#05070a` | 9.10 |
| HUD build stamp | `#stamp` | `#8b98a5` | `#05070a` | 6.85 |
| HUD objective | `#objective` | `#9aa5b1` | `#05070a` | 8.06 |
| HUD Manager state | `#state` | `#8b98a5` | `#05070a` | 6.85 |
| Subtitle line | `#subtitle` | `#d8dee9` | `#03060a` (0.88 black over scene) | 15.03 |
| Pause heading | `.pause-heading` | `#d8dee9` | `#080c12` | 14.51 |
| Pause hint | `.pause-hint` | `#8b98a5` | `#080c12` | 6.66 |
| Resume button | `.pause-resume` | `#05070a` | `#e0a33c` | 9.10 |
| Resume button, hover | `.pause-resume:hover` | `#05070a` | `#f0b955` | 11.31 |
| Pause section heading | `.pause-section-heading` | `#8b98a5` | `#080c12` | 6.66 |
| Control map row | `.pause-control` | `#9aa5b1` | `#080c12` | 7.83 |
| Option label | `.option-label` | `#9aa5b1` | `#080c12` | 7.83 |
| Option readout | `.option-value` | `#e0a33c` | `#080c12` | 8.84 |
| Select text | `select.option-input` | `#d8dee9` | `#0b1118` | 14.03 |
| Options note | `.options-note` | `#8b98a5` | `#080c12` | 6.66 |
| Secondary button | `.pause-secondary` | `#d8dee9` | `#080c12` | 14.51 |
| Danger button | `.pause-danger` | `#e0a33c` | `#080c12` | 8.84 |
| Restart confirm text | `.pause-confirm-text` | `#d8dee9` | `#130b0c` | 14.38 |
| Caught line | `#caught span` | `#9aa5b1` | `#000000` | 8.39 |
| Ending title | `.ending-title` | `#8b98a5` | `#080c12` | 6.66 |
| Ending line | `.ending-line` | `#d8dee9` | `#080c12` | 14.51 |
| Ending label | `.ending-label` | `#8b98a5` | `#080c12` | 6.66 |
| Ending task row | `.ending-task` | `#9aa5b1` | `#080c12` | 7.83 |
| Ending task, filed | `.ending-task.is-filed` | `#e0a33c` | `#080c12` | 8.84 |
| Ending task, missed | `.ending-task.is-missed` | `#b98a8a` | `#080c12` | 6.59 |
| Ending time | `.ending-time` | `#9aa5b1` | `#080c12` | 7.83 |
| Ending restart button | `.ending-restart` | `#05070a` | `#e0a33c` | 9.10 |
| Title overlay flavour line | `#overlay p` | `#8b98a5` | `#03060a` | 6.90 |
| Email from | `.email-from` | `#e0a33c` | `#080c12` | 8.84 |
| Email subject | `.email-subject` | `#d8dee9` | `#080c12` | 14.51 |
| Email body | `.email-body` | `#9aa5b1` | `#080c12` | 7.83 |

Lowest static ratio: 6.59:1 (`.ending-task.is-missed`). No static surface is under 4.5:1.

### 2b. HUD text over the rendered scene — **this is where it fails**

`#hud` (`src/styles.css:9`) has no background, no scrim and no text-shadow, so the actual background of every HUD colour is the live 3D frame. Measured on one ordinary frame of floor 1 (lit ceiling and lamp-lit wall behind the top strip):

| Element | Colour | Background behind it (median pixel) | Median ratio | Worst pixel in the box | Worst ratio |
|---|---|---|---|---|---|
| `#clock` | `#d8dee9` | `#aa9a7a` | **2.04 FAIL** | `#f0eadf` | **1.13 FAIL** |
| `#objective` | `#9aa5b1` | `#605f55` | **2.57 FAIL** | `#f0ebdf` | **2.10 FAIL** |
| `#keycard` | `#e0a33c` | `#4e422e` | 4.42 FAIL | `#d7c9ae` | **1.36 FAIL** |
| `#stamp` | `#8b98a5` | `#5f6058` | **2.16 FAIL** | `#64665d` | **1.98 FAIL** |
| `#state` | `#8b98a5` | `#302615` | 5.05 pass | `#5a5d55` | **2.28 FAIL** |

The ratio is not a constant — across a single frame it ranges from 15.5:1 (dark carpet) to 1.13:1 (lit ceiling). Under the lit ceiling the clock, the objective line and the build stamp are effectively unreadable (see `shot_hud.png` in the audit working files). This is the largest single accessibility defect in the build: it affects every player on every frame, not only the players who change a setting.

The same applies to the pause screen's top strip: `#pause::before` starts at `inset: 104px` (`src/styles.css:29`) so the clock and the noise bar stay undimmed while paused — deliberate, and the HUD strip ends at 71 px at 100 % scale and 84 px at 140 %, so nothing is *covered*, but the top strip is still drawn over the undimmed scene.

The noise bar (`#noise-bar`, `#e0a33c` on the `#16202a` track) has its own background and is not affected.

---

## 3. Colour-only signals

Rule: no state may be carried by colour alone; the paired word or shape must be named.

| Signal | Carried by | Word / shape paired with it | Verdict |
|---|---|---|---|
| Caught screen | one line of text on black | the sentence itself ("Your session has expired.") | **PASS** — no colour encoding |
| Ending rows | `.is-filed` amber vs `.is-missed` pink | the string suffix — "Printer page - filed" / "Printer page - not filed" (`src/ui/strings.js:187-188`, `src/ui/Hud.js:246-249`) | **PASS** — colour is redundant with the word |
| Noise bar | `#e0a33c` fill | **width** of the bar is the signal (0–100 %), colour is decoration (`src/ui/Hud.js:180`) | **PASS** for colour-only; see A-07 for the missing text value |
| Keycard | amber text | the word "KEYCARD n" (`src/ui/strings.js:67`) | **PASS** |
| Manager state | grey uppercase text | the word — patrol / investigate / chase (`src/ui/strings.js:69-71`) | **PASS** |
| Subtitle | amber left bar | the bracketed direction word in the cue ("[left] footsteps, slow") plus the text | **PASS** |
| Focus ring | `outline: 2px solid #d8dee9` (`src/styles.css:58`) | a shape (2 px outline), not a hue | **PASS** — but never exercised, see A-08 |
| Pause "Restart night" danger button | amber text on a brown border (`src/styles.css:53`) | the word "Restart night" | **PASS** |

No state in the build is signalled by colour alone.

---

## 4. Keyboard and focus

Run against the built bundle in headless Chromium, 1280x720, `dist/` served under `/overtime/`.

| Check | Result | Evidence |
|---|---|---|
| Title screen startable with the keyboard | **FAIL** | `#overlay` is a `<div>` with a `click` listener and no `tabindex`, `role` or key handler (`index.html:123-127`, `src/core/Game.js:144-150`). Enter and Space at the title leave the overlay up; the clock never starts. |
| Pause opens from the keyboard | **PASS** | Esc opens `#pause`; focus lands on `#pause-resume` (`src/ui/PauseScreen.js:147`). |
| Pause closes from the keyboard | **PASS** | Enter on the focused Resume button closes it; Esc closes it too. |
| Focus reaches the options | **FAIL** | Six Tab presses from `#pause-resume` leave focus on `#pause-resume`. Shift+Tab, ArrowDown and PageDown do the same. `src/core/Input.js:10` calls `e.preventDefault()` on every Tab keydown on `window`, unconditionally, so the browser's focus traversal never runs. Tab is the email-log key, so the block is deliberate — but it is not scoped to gameplay. |
| Options operable once focused | **PASS (by hand)** | With `#opt-fov` focused by script, ArrowRight moved it 72 → 73 and the readout updated to "73°". The inputs themselves work; only the way to reach them is missing. |
| Restart night reachable by keyboard | **FAIL** | Focus never leaves `#pause-resume`; the Restart button (`index.html:112`) is pointer-only. |
| Ending screen reachable by keyboard | **FAIL** | `Hud.showEnding()` (`src/ui/Hud.js:227-253`) sets text and unhides the overlay but never moves focus. Measured: `document.activeElement` is `BODY` after the ending is shown, and Tab leaves it on `BODY`. "Start a new night" is pointer-only. |
| Focus trap in the pause dialog | **NOT IMPLEMENTED** | `#pause` declares `role="dialog" aria-modal="true" aria-labelledby="pause-heading"` (`index.html:45`) but there is no trap in `src/ui/PauseScreen.js`; `#hud` and `#game` are not `aria-hidden` or `inert` (measured: both `null`). Today focus cannot escape only because Tab is dead — fixing the Tab block without adding a trap will let focus wander behind the dialog. |
| Focus restored on close | **FAIL (minor)** | `PauseScreen.hide()` (`src/ui/PauseScreen.js:156-163`) restores nothing; `activeElement` is `BODY` after resuming. Muted by pointer lock re-engaging. |
| Restart confirm announced / focused | **FAIL** | `#pause-confirm` has no `role` or `aria-live` (`index.html:115`); focus stays on `#pause-resume` when it appears (measured). |
| Caught screen blocks input | **PASS** | `Hud` installs a capture-phase swallow for `keydown`, `mousedown`, `pointerdown`, `click`, `contextmenu`, `touchstart` (`src/ui/Hud.js:100-108`), with `keyup` deliberately let through. Measured: Esc during the caught screen does not open the pause screen; a `mousedown` dispatched on `#pause` is `defaultPrevented`. The screen is up for `CONFIG.caught.screenSeconds = 2` (`src/config.js:244`). |
| What happens on Tab | Tab is swallowed globally by the game input | `src/core/Input.js:10`; verified `defaultPrevented === true` for a synthetic Tab keydown |

**Keyboard-only walkthrough result:** the walkthrough stops at the **title screen** — floor reached: none. The action that stopped it: starting the game, which needs a mouse click on `#overlay`. Everything after that (look, pointer lock) is pointer by design per the charter, so the mouse-look dependency is expected; the missing keyboard path for start, options, restart and the ending is not.

Every action that needs a pointer, listed:

1. Start the night — click the title overlay.
2. Look around — pointer lock (`src/core/Input.js:19-24`), by design.
3. Open the pause screen's options — no Tab path to any of the nine inputs.
4. Restart the night from the pause screen.
5. Answer the restart confirmation.
6. Start a new night from the ending screen.

---

## 5. Subtitles

| Check | Result | Evidence |
|---|---|---|
| Sound cues carry text | **PASS (partially)** | Every one of the 13 recipes has a subtitle string; `tests/audio.test.js` asserts `subtitles.json` matches the recipe table. 6 cues actually fire in the build (see below). |
| The option turns them off | **PASS** | `Hud.subtitle()` returns false and hides the line when `settings.get('subtitles')` is false (`src/ui/Hud.js:132-135`); the store subscription takes down a cue already on screen (`:82-84`). |
| Cues caption sounds, not dialogue | **PASS** | Cue text is a bracketed direction plus an event ("[left] footsteps, slow"); no dialogue anywhere. |
| The subtitle line is readable | **PASS with one gap** | `#d8dee9` on `rgba(3,6,10,0.88)` = **15.03:1**; 14 px, 1.5 line-height, bottom-centre, 640 px max width; measured box 229x35 px at 1280x720, sitting at y 621–656, clear of the Manager state line (y 682–702) and of the noise bar (y 78–84). **Gap:** it does not scale with the HUD scale option — measured 14 px at both 100 % and 140 % (`src/styles.css:22`), while `#hud` went 14 → 19.6 px. |
| Announced to assistive tech | **PASS (with a caveat)** | `role="status" aria-live="polite"` on `#subtitle` (`index.html:40`); `aria-label="Sound cue"` is set from the string table (`src/ui/Hud.js:55`), which on some screen readers replaces the cue text as the region's name — a visually hidden label is the safer pattern (A-14). |
| Coverage: does every sound get captioned? | **FAIL** | 13 cues are defined; only 6 are ever played, so 7 can never be captioned: `footstep_manager` (the priority-1 cue — the Manager's own footsteps), `footstep_carpet`, `keyboard`, `stamp`, `server_beep`, `phone_ring`, `lamp_buzz`. `sound.play()` is called at only 6 sites (`src/core/Game.js:148,149,465,526,594,678`). |
| Direction word is accurate | **FAIL** | The direction is derived from the pan (`src/audio/subtitles.js:33-38`) and is omitted entirely when no pan is supplied, so an un-positioned cue prints a bare phrase. And `cue.footsteps.slow` is the fixed string "[left] footsteps, slow" fired on the patrol→chase transition (`src/core/Game.js:560`), whatever side the Manager is actually on — the direction is not computed. |
| Playable without hearing | **PARTIAL** | The Manager's state word and the noise bar are both visual, so the core loop survives. The phone ring (18 m noise) and the Manager's approach have no visual of their own, and neither sound is played, so a deaf player gets the state word on chase and nothing before it. |

---

## 6. Findings

Severity: **Critical** blocks a player from playing at all; **High** blocks a class of player from a core task or breaks a stated design rule; **Medium** degrades the experience or the option is misleading; **Low** polish.

| ID | Sev | Screen | Element | Measurement | Fix owner |
|---|---|---|---|---|---|
| **A-01** | Critical | HUD, every frame | `#hud`, `#clock`, `#objective`, `#keycard`, `#stamp`, `#state` — `src/styles.css:9,10,11,12,13,14,17` | No scrim: measured 2.04:1 (clock, median), 2.57:1 (objective), 2.16:1 (stamp), 4.42:1 (keycard), worst pixel 1.13:1; range across one frame 15.5:1 → 1.13:1 | ui-engineer |
| **A-02** | High | Pause → Options | Difficulty select — `src/ui/Settings.js:108-118` | Stored, never read: no `settings.get('difficulty')` anywhere in `src/`. All three values play identically | gameplay-engineer |
| **A-03** | High | Pause → Options | Hold to interact select — `src/ui/Settings.js:101-107`, `src/core/Game.js:537-546` | Stored, never read: `holding = eDown` is unconditional. "Toggle" does nothing | gameplay-engineer |
| **A-04** | High | Pause → Options | Head bob slider — `src/ui/Settings.js:67-76` | Stored, never read: no head bob in `src/player/Player.js` to scale. 0–100 % does nothing | gameplay-engineer |
| **A-05** | Medium | Pause → Options | Reduce flicker checkbox — `src/ui/OptionsPanel.js:120` vs `src/systems/Lighting.js:52-58` | Writes `body.dataset.reduceFlicker`; nothing reads it. `Lighting.update` applies `flickerBase + flickerDepth*sin(...)` unconditionally | gameplay-engineer |
| **A-06** | Medium | Subtitle line | `#subtitle` — `src/styles.css:22` | Font size fixed at 14 px; measured 14 px at HUD scale 100 % and 140 % while `#hud` went 14 → 19.6 px | ui-engineer |
| **A-07** | Medium | HUD | Noise bar — `index.html:18`, `src/ui/Hud.js:180` | Carried by width only; no `role`, no `aria-valuenow`, no number. A screen-reader player gets nothing from it | ui-engineer |
| **A-08** | High | Pause screen | All nine inputs, Restart button — `src/core/Input.js:10` | `Tab` is `preventDefault()`ed on `window` unconditionally. Measured: 6× Tab, Shift+Tab, ArrowDown, PageDown from `#pause-resume` all leave focus unchanged | ui-engineer |
| **A-09** | High | Title screen | `#overlay` — `index.html:123-127`, `src/core/Game.js:144-150` | `div` with a click listener only; no `tabindex`/`role`/key handler. Enter and Space leave the overlay up. The night cannot be started from the keyboard | ui-engineer |
| **A-10** | High | Ending screen | `#ending-restart` — `src/ui/Hud.js:227-253` | `showEnding()` never moves focus; measured `activeElement === BODY`, and Tab leaves it on BODY. Restart is pointer-only | ui-engineer |
| **A-11** | Medium | Caught screen | `#caught` — `index.html:26`, `src/core/Game.js:683` | No `role="alert"` / `aria-live`; the line is written directly by `Game.caught()` rather than through `Hud.showCaught()` (`src/ui/Hud.js:209`), so a screen reader user is never told the night was lost | ui-engineer |
| **A-12** | Medium | Subtitle line | Cue coverage — `src/core/Game.js:148,149,465,526,594,678` | 13 cues defined, 6 played; 7 never captioned, including `footstep_manager` (priority 1) and `phone_ring`. `cue.printer.start` and `cue.phone.ring` (`src/ui/strings.js:131-132`) are dead string keys | gameplay-engineer + audio-designer |
| **A-13** | Medium | Subtitle line | `cue.footsteps.slow` — `src/core/Game.js:560`; `src/audio/subtitles.js:33-38` | Direction word is the fixed "[left]" regardless of where the Manager is; un-positioned sounds get no direction word at all | ui-engineer |
| **A-14** | Low | Subtitle line | `#subtitle` — `src/ui/Hud.js:55` | `aria-label` on a live region can replace the announced cue text on some screen readers; use a visually hidden label element instead | ui-engineer |
| **A-15** | Low | Pause → Options | No quality option — `src/render/presets.js:75`, `src/render/adaptive.js:147`, `src/ui/Settings.js:39-119` | `settings.get('quality')` always returns `undefined` (no such key in `SETTINGS_SPEC`); the preset is URL-only (`?quality=`). Dead read path | ui-engineer |
| **A-16** | Low | Pause screen | `#pause .pause-card` — `src/styles.css:28-31` | Card is 867 px tall in a 720 px viewport (`scrollHeight 867`, `clientHeight 720`); Restart night and Reset to defaults sit below the fold, `elementFromPoint` at their centres returns `null`. No scroll cue | ui-engineer |
| **A-17** | Low | Pause screen | `#pause-confirm` — `index.html:115`, `src/ui/PauseScreen.js:108-111` | Confirm is not announced and does not take focus (measured: focus stays on `#pause-resume`); no focus trap in the dialog at all, only the dead Tab key | ui-engineer |
| **A-18** | Low | Pause screen | `PauseScreen.hide()` — `src/ui/PauseScreen.js:156-163` | Focus is not restored on close; `activeElement` is `BODY` after resuming | ui-engineer |
| **A-19** | Low | Pause screen | Smallest text — `src/styles.css:34,38,49,84,86` | 11 px for the pause hint, section headings, options note and ending labels; the HUD scale option does not reach any of them | ui-engineer |

---

## 7. Fixes, ranked by impact

1. **A-01 — give the HUD a backdrop.** A scrim (a `linear-gradient` from `rgba(3,6,10,0.75)` to transparent behind the top strip and a bottom band behind `#state`), or a 1 px dark text-shadow on the HUD text. One change in `src/styles.css` fixes every colour in the 2b table and moves every player's worst case from 1.13:1 to well over 4.5:1.
2. **A-08 — scope the Tab block.** In `src/core/Input.js:10`, only `preventDefault()` on Tab while the pointer is locked (or while no dialog is focused), so the pause screen and the ending screen get normal focus traversal. Ship it with the trap in item 5.
3. **A-09 — make the title startable by keyboard.** Give `#overlay` `role="button" tabindex="0"` and a `keydown` handler for Enter/Space that runs the same code as the click, and say so in the hint ("Click or press Enter to look around").
4. **A-10 — move focus when the ending appears.** `Hud.showEnding()` should `this.restartEl.focus()`; also `aria-live` the ending title.
5. **A-17/A-18 — a real focus trap and focus restore in `PauseScreen`**: remember `document.activeElement` on `show()`, restore on `hide()`, keep Tab cycling inside `#pause`, and move focus into `#pause-confirm` when the restart question opens.
6. **A-02/A-03/A-04/A-05 — wire up or remove the four dead settings.** Difficulty and hold-to-interact are the two that promise a player something; if the numbers are not in `config.js` yet, either add them or hide the option until they exist. Reduce flicker needs one read in `Lighting.update` (`if (document.body.dataset.reduceFlicker === 'on') depth = 0`).
7. **A-06 — let the HUD scale reach the subtitle line**: `font-size: calc(14px * var(--hud-scale, 1))` on `#subtitle`, and the same for the pause card.
8. **A-11 — announce the caught screen**: `role="alert"` on `#caught`, and route the line through `Hud.showCaught()` instead of writing `#caught-line` from `Game.caught()`.
9. **A-12/A-13 — finish subtitle coverage**: play the cues that exist (`footstep_manager`, `phone_ring`, `stamp`, `server_beep`), or delete the strings; compute the direction word from the real pan rather than hardcoding "[left]".
10. **A-07 — give the noise bar a value**: `role="meter"` with `aria-valuenow` updated in `Hud.update`, or print the level as a number.
11. **A-16/A-19 — pause-screen layout**: cap the card height and let it scroll inside, or use two columns, so Restart is on screen at 720p; raise the 11 px text to 12 px.

---

## 8. Conformance list

| Check | Result | Screen | Evidence |
|---|---|---|---|
| Nine settings present in the panel | pass | Pause | `index.html:61-105`; `tests/ui-options.test.js` 379/379 |
| Every option is a setting, not a mode | pass | Pause | `SETTINGS_SPEC` only; no mode flag anywhere |
| Every option is read by the game | **fail** | Pause | 4 of 9 never read — §1 |
| Contrast ≥ 4.5:1, static UI | pass | all | lowest 6.59:1 — §2a |
| Contrast ≥ 4.5:1, HUD over the scene | **fail** | HUD | 1.13:1 worst, 2.04:1 median — §2b |
| No state by colour alone | pass | all | §3 — every colour has a word or a shape |
| Subtitles caption sound cues | pass | HUD | `src/audio/recipes.js`, `subtitles.json`, `tests/audio.test.js` |
| Subtitles option turns them off | pass | HUD | `src/ui/Hud.js:132-135` |
| Every sound cue that can play has a subtitle | pass | HUD | 13/13 recipes have strings |
| Every cue that has a string actually plays | **fail** | HUD | 6 of 13 — A-12 |
| Subtitle line readable | pass | HUD | 15.03:1, 14 px, clear of HUD rows |
| Game playable without hearing | partial | all | state word + noise bar are visual; phone and approach have no visual — §5 |
| Game finishable with the keyboard alone | **fail** | Title → Pause → Ending | stopped at the title overlay — §4 |
| Pause screen usable without a mouse | partial | Pause | Esc/Enter work; options and Restart do not — §4 |
| Caught screen blocks input | pass | Caught | capture-phase swallow, 2 s — §4 |
| Focus trap in the pause dialog | **fail** | Pause | none implemented — A-17 |
| HUD never covers the clock or the noise bar | pass | HUD, Pause | HUD strip ends at y 71 px (100 %) and y 84 px (140 %); pause backdrop starts at 104 px; measured at HUD scale 100 % and 140 % |
| Build is clean | pass | — | `npm test` 379/379 in 20 files; `npm run build` ok, 706.65 kB / 183.04 kB gzip |

---

## 9. Report block

```
DONE
  M5 accessibility audit of the built bundle (v0.5.1, 2026-12-31 18:34 UTC) — docs/accessibility/m5-audit.md. Check: 19 findings, 9 settings traced to their consumer, 33 static contrast ratios computed, 5 HUD ratios measured from the rendered frame.
  Settings trace — 4 of the 9 options are consumed (mouseSensitivity, invertY, fov, subtitles), 1 partially (hudScale), 4 are stored and never read (headBob, reduceFlicker, holdToInteract, difficulty). Check: grep for each key across src/.
  Contrast measurement — every static surface passes, lowest 6.59:1; the HUD over the rendered scene fails, worst pixel 1.13:1. Check: WCAG luminance on styles.css hex values and on pixels sampled from shot_nohud.png.
  Keyboard audit in Chromium at 1280x720 — title not startable, options and Restart unreachable, ending restart unreachable, caught screen blocks input. Check: focus read after every key press.
  Subtitle audit — option works, line is 15.03:1 and readable, 13 cues defined, 6 ever played. Check: sound.play call sites in src/.
CHANGED
  Docs: docs/accessibility/m5-audit.md (new) — the only file this role writes.
CHECKED
  npm test — 379/379 passing, 20 files
  npm run build — ok, 183.04 kB gzip JS, 1.76 kB gzip CSS
  Headless Chromium 1280x720 against dist/ — 5 scripted passes: keyboard/focus, hit tests, contrast sampling of the rendered frame, console clean apart from WebGL driver performance warnings
NOT CHECKED
  Floors 2 to 5, the lift and the ending were not played to in a browser — the ending screen was exercised by unhiding #ending in the DOM, not by finishing the night. The owner can check by playing a floor to the ending and pressing Tab.
  Screen-reader behaviour (NVDA, VoiceOver) was not run; the aria findings come from the markup and the DOM, not from a spoken session.
  Floors 4 and 5 are dark and floor 3 is lamp-lit, so the HUD contrast there may differ from the floor 1 frame measured here.

OPEN
  Should Tab keep opening the email log, or move to a different key, so the options panel can use normal focus traversal? Default: keep Tab for the email log and suppress the block while a dialog has focus.
  Do the four unread settings ship as options in M5, or are they cut from the panel until the gameplay numbers exist? Default: cut from the panel.
  Should the HUD scrim dim the scene behind the top strip, given the pause backdrop is deliberately drawn below it? Default: a gradient scrim, keeping the clock and noise bar undimmed in layout.
NEXT
  ui-engineer takes A-01, A-08, A-09, A-10 and A-06 (the five fixes that need no gameplay change), then re-check.
```

---

### Audit artefacts (working files, not delivered)

- `contrast.py` — the ratio calculator, all 33 static pairs plus the scene-over colour grid.
- `shot_hud.png`, `shot_pause.png` — the frame the 2b table was sampled from, with the HUD drawn.
- `shot_nohud.png` — the same frame with `#hud` hidden, sampled for background pixels.
- `browser_check.py` … `browser_check5.py` — the five headless Chromium passes.
