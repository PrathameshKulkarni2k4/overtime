# Quality bar — Overtime, M4

The checklist a screenshot or a build is judged against. Numbers are from `look.md` and
`palette.json`. Tick a box only with the evidence named beside it.

## The look test — the screenshot

- [ ] The screenshot is taken with the HUD hidden. Name the file.
- [ ] A reader who has not seen the game says "office" without a caption.
- [ ] The shot is 1280x720 or larger, from a normal eye height, not a debug camera.
- [ ] No surface shows a grey-box colour: `#2a2f36`, `#1a1d22`, `#3b424c` are gone from the render.

## The palette

- [ ] Every colour in the shot is one of the eight hexes: void `#05070A`, wall `#8C97A3`, dado
      `#3B4652`, carpet `#2A2F36`, lamp `#FFE2B0`, torch `#E8EEF5`, alert `#A63A2B`, paper `#E9E6E0`.
- [ ] `palette.json` has eight colours, each with a name and a hex, and the count is quoted.
- [ ] `palette.json` has eight materials or fewer, and the row count is quoted.
- [ ] Every material row has a colour, a roughness number, a metalness number and a texture name.
- [ ] `grep -nE "#[0-9a-fA-F]{6}" src/` returns no hex literal outside `src/config.js`.
- [ ] No material is added without its own row in the list.

## The lighting

- [ ] The room shows three sources and no more: sodium lamps, the torch, rack LEDs and exit signs.
- [ ] Lamp colour is warm (`#FFE2B0`, 2700 K); the torch is cold (`#E8EEF5`, 5600 K); nothing else
      is a warm surface.
- [ ] The lamp level matches the clock: 100% at 8:14 pm, 80% at 10:30 pm, 60% at midnight, 45% at
      2 am, 30% at 4 am to 9 am. Quote the clock time with the shot.
- [ ] Fog density is between 0.035 and 0.070 and the far end of a corridor is not fully readable.
- [ ] Nothing that must never flicker does: torch, rack LEDs, exit signs, reception lamps, HUD.
- [ ] With reduce-flicker on, no lamp flickers.
- [ ] Rack LEDs and exit signs cast no light.

## The room

- [ ] The room has exactly one memorable detail. Name it, and name the second one if found.
- [ ] No room is lit evenly: a bright patch and a dark corner are both visible in the shot.
- [ ] Every prop in the shot has a contact shadow. Name any prop that floats.
- [ ] Every prop is under 300 triangles. Quote the highest count in the room.
- [ ] No prop position is a literal in code; it is read from the layout file.
- [ ] The room's prop kit is listed by path, each with the palette colour it uses.

## The build

- [ ] `npm test` passes; quote the count.
- [ ] `npm run build` is ok and the bundle is under 1.5 MB gzipped; quote the size.
- [ ] 60 fps at 1080p on integrated graphics; quote the frame time.
- [ ] Console clean on load and after one floor walk.
- [ ] Under 2,000 draw calls and under 300 meshes per floor.

## Verdict

- [ ] **Pass** — every box above is ticked with its evidence.
- [ ] **Fail** — name the unticked box, the room and the screenshot it was seen in.
