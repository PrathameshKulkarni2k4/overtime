# The M4 look — Overtime

Working look spec for M4. Numbers are the design book's (chapters 24, 26, 27, 28, 29, 31), in
`src/config.js`. Data: `palette.json`; review: `quality-bar.md`.

## The five rules of the look

1. **Eight colours, eight materials.** Every surface colour is a key in `palette.json`; no hex
   literal in code.
2. **Cold surfaces, warm light.** Walls and floors are grey-blue; only a sodium lamp is warm.
3. **No room is lit evenly.** A bright patch, a dark corner, fog on the far end.
4. **One memorable detail per room, never two.**
5. **The look test decides.** HUD hidden, a screenshot reads as an office.

## Palette — 8 colours

| Role | Hex | Where |
|---|---|---|
| void | `#05070A` | Fog, background, far dark |
| wall | `#8C97A3` | Plaster, ceiling, metal |
| dado | `#3B4652` | Dado, laminate desk |
| carpet | `#2A2F36` | Every floor |
| lamp | `#FFE2B0` | Sodium lamp, 2700 K |
| torch | `#E8EEF5` | Torch beam, 5600 K; glass |
| alert | `#A63A2B` | Exit signs, alarm, Manager's tie |
| paper | `#E9E6E0` | Pages, notices, labels |

## Lighting

Three sources per room, no others.

1. **Sodium lamps** — `lamp`, 2700 K, 18 m reach, a point light at 2.7 m, three per floor.
2. **Torch** — `torch`, 5600 K, 8 m reach, 30 degrees either side of the look direction.
3. **Rack LEDs and exit signs** — emissive meshes in `alert` and `torch`, casting no light.

**Dimming.** Lamp level 100% at 8:14 pm, 80% at 10:30 pm, 60% at midnight, 45% at 2 am, 30% at
4 am and to 9 am, linear between rows; the fill follows the same level. **Fog** exponential: 0.035
at 8:14 pm, 0.070 at 4 am, held to 9 am.

**Never flickers:** the torch, rack LEDs, exit signs, the reception lamps, the HUD. Flicker is a sine
pair on the sodium lamps only: 0.85 base, 0.15 depth, 7 Hz. Reduce-flicker turns it off.

## Materials — 8

| Name | Colour | Roughness | Metalness | Texture | Where |
|---|---|---|---|---|---|
| office carpet | `#2A2F36` | 0.95 | 0 | fibre | Every floor |
| painted plaster | `#8C97A3` | 0.85 | 0 | roller | Above the dado |
| dado panel | `#3B4652` | 0.60 | 0 | panel joint | Lower walls |
| suspended ceiling | `#8C97A3` | 0.90 | 0 | tile grid | The ceiling |
| laminate desk | `#3B4652` | 0.55 | 0 | laminate grain | Desks, cabinets |
| brushed metal | `#8C97A3` | 0.35 | 0.90 | brush | Lift, handles, racks |
| glass | `#E8EEF5` | 0.05 | 0 | frost | Partitions, doors |
| paper | `#E9E6E0` | 0.90 | 0 | fibre | Pages, notices, labels |

## Props and rooms

Silhouette first: a prop not readable in black is not finished. Under 300 triangles per prop; the
detail is in the texture. Every prop has a contact shadow, or it floats. Placement is data from the
layout file, never a literal in code.

## The quality bar

1. **Look test** — screenshot, HUD hidden: it reads as an office.
2. **One detail** — one memorable detail per room, no more.
3. **Not even** — a bright patch and a dark corner in the same shot.
4. **On budget** — eight hexes, eight materials, props under 300 triangles, 60 fps at 1080p.

*Defaults where the book is open: ceiling `wall` (no ceiling colour in the palette), carpet on every
floor (§12 names tile, the list has none), fog ramping on the dim table, texture names the
generator's.*
