/**
 * Regenerate the two documents the audio-designer checklist asks for, from
 * RECIPES (the single source of truth):
 *
 *   node src/audio/generate.js
 *
 *   src/audio/subtitles.json  one string per sound key
 *   src/audio/sounds.md       the sound list, one row per sound
 *
 * Dev tool only — nothing in the game imports it. tests/audio.test.js asserts
 * both files still match the table.
 */

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RECIPES, PRIORITY_ORDER } from './recipes.js';
import { MIX } from './mix.js';
import { subtitleTable } from './subtitles.js';

const here = (name) => fileURLToPath(new URL(name, import.meta.url));

writeFileSync(here('./subtitles.json'), `${JSON.stringify(subtitleTable(), null, 2)}\n`);

const rows = PRIORITY_ORDER.map((key) => {
  const r = RECIPES[key];
  const length = r.looped ? `${Math.round(r.length * 1000)} ms loop` : `${Math.round(r.length * 1000)} ms`;
  return `| \`${key}\` | ${r.name} | ${r.recipe} | ${length} | ${r.gainDb} dB | ${r.priority} | \`${r.subtitleKey}\` | ${r.subtitle} |`;
});

const markdown = `# Overtime — the sound list

Every sound is synthesised at runtime with the Web Audio API from oscillators
and noise buffers. No audio file ships. No music.

Levels are set in one place: \`MIX.layers\` in \`src/audio/mix.js\`. The dB column
below is the same number, and \`tests/audio.test.js\` asserts they agree.

Priority 1 is the cue the player must not miss — the Manager's footsteps.
Nothing is mixed louder than it.

| Key | Sound | Recipe | Length | Level | Priority | Subtitle key | Subtitle |
|---|---|---|---|---|---|---|---|
${rows.join('\n')}

## The mix

| Layer | Level | Sounds |
|---|---|---|
| manager | ${MIX.layers.manager} dB | the Manager's footsteps |
| player | ${MIX.layers.player} dB | the player's footsteps, scaled by the noise radius |
| task | ${MIX.layers.task} dB | keyboard, printer, stamp, phone, server beep |
| interface | ${MIX.layers.interface} dB | lift ding, email chime, caught sting |
| hum | ${MIX.layers.hum} dB | fluorescent hum, lamp buzz |
| ambient | ${MIX.layers.ambient} dB | the ambient bed |

**The duck.** While the Manager is within ${MIX.duckRadius} m of the camera, every
layer except his own falls by ${Math.abs(MIX.duckDb)} dB. \`setDuck(duckAmount(distance))\` every frame.

**Position.** A sound with a \`position\` gets a stereo pan from the angle between
the camera and the source (\`panFor\`) and a 1/r roll-off with a ${MIX.rolloffRef} m
reference (\`rolloffGain\`).

**The voices.** Each recipe is built from oscillators and a noise buffer in
\`src/audio/voices.js\`. A voice trims its own waveform where the waveform
reads louder than its level (a square wave, a full-scale thud), so no sound
renders a peak above the Manager's footstep.

**Subtitles.** Every cue has one: 13 recipes, 13 keys. The wording lives in the
one string table (\`src/ui/strings.js\`) under the row's \`subtitleKey\` — \`sub.<sound key>\`,
plus the three \`sub.footstep_carpet.<state>\` variants — and \`subtitles.json\` is the
same 13 lines generated from it. A positioned sound is prefixed with its direction:
\`[left] footsteps, slow\`, computed from the real pan.
`;

writeFileSync(here('./sounds.md'), markdown);
console.log(`wrote subtitles.json (${Object.keys(subtitleTable()).length} keys) and sounds.md (${rows.length} rows)`);
