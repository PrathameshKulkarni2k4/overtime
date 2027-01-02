export const CONFIG = {
  cell: 2,
  player: {
    radius: 0.3,
    eyeHeight: 1.6,
    crouchEyeHeight: 1.0,
    walkSpeed: 3.2,
    crouchSpeed: 1.4,
    sprintSpeed: 5.4,
    mouseSensitivity: 0.0022,
    pitchLimit: 1.2,
  },
  noise: {
    walk: 6,
    crouch: 1.2,
    sprint: 12,
    decayPerSecond: 14,
  },
  manager: {
    patrolSpeed: 1.5,
    investigateSpeed: 2.2,
    chaseSpeed: 2.8,
    catchDistance: 1.1,
    alertDistance: 6,
    caughtGrace: 6,
    // Sight: a cone in front of him. 10 m with the dark, 13 m (30% further)
    // when the player's torch is on and he is facing them. 60 degrees is the
    // book's cone (DESIGN.md 7, Senses); the M3 brief fixes only the ranges.
    sightRange: 10,
    torchSightRange: 13,
    sightFovDegrees: 60,
    // He walks to a hiding spot a noise gave away, then looks inside this long.
    lookInsideSeconds: 3,
    // Escalation: every filed task takes one waypoint off every floor's route,
    // 8 at the start and 3 once five tasks are filed.
    routeWaypointsStart: 8,
    routeWaypointsMin: 3,
    routeWaypointsPerTask: 1,
    // His footsteps (M5): the loudest cue in the mix (sounds.md, priority 1).
    // One step every 1.2 s at patrol speed and every 0.7 s in a chase; a
    // search (investigate) walks at the patrol cadence. Book chapter 30.
    stepSeconds: { patrol: 1.2, investigate: 1.2, chase: 0.7 },
    // Twist 1 (docs/story/twists.md 3): he walks the floor the record is on,
    // not the floor the player is on. false puts him back on the player's floor.
    followObjective: true,
    // Q9: the night-2 variant. Once a night, when the lift call dings on the
    // floor he stands on, he walks to that floor's lift and waits there for
    // this long before the patrol takes him back. liftWaitRadius is how close
    // to the lift counts as arrived (metres). Night 1 never asks.
    liftWaitSeconds: 6,
    liftWaitRadius: 0.5,
    // Q6, moved here by R7: how long he keeps the perpendicular side he went
    // round one furniture cell on, in seconds.
    sideStepSeconds: 0.75,
    // R7: the bounded path round a furniture cluster. pathBudgetCells is the
    // most cells one search expands (four neighbours each, so at most 4 x 48
    // solidAt calls a run) - a desk cluster, not a route across the building:
    // a goal further off than that gets no path and Q6's behaviour stands.
    // pathReplanSeconds is the least time between two searches.
    pathBudgetCells: 48,
    pathReplanSeconds: 0.35,
    // S1: the filing payoff. A filed field puts him into a short shift
    // (Manager.startFiledShift): he walks the patrol faster and he hears a
    // noise a little past its own radius. It runs out after shiftSeconds and
    // he is back at the numbers above - a state he enters and leaves. Both
    // terms are per filed field and clamped (filedHearingBonus /
    // filedPatrolScale in Manager.js): 1 field is 1.05x and 0.6 m, 5 fields is
    // 1.25x and 2.4 m. Only patrol speed moves; the chase and investigate
    // speeds, the corridor and his reachability are untouched.
    filing: {
      shiftSeconds: 12,
      hearingBonusPerField: 0.6,
      hearingBonusMax: 2.4,
      patrolSpeedPerField: 0.05,
      patrolSpeedMax: 0.25,
    },
  },
  // Difficulty (M5): the three levels the options panel offers (Settings.js,
  // SETTINGS_SPEC.difficulty) and the numbers the design book gives each: the
  // noise radius the player makes, the Manager's speed, and the clock rate are
  // each multiplied by their entry here. Read them through
  // difficultyMultipliers() below - nothing else reads this table.
  difficulty: {
    // The level used when the setting is missing or is not one of the three.
    fallback: 'standard',
    levels: {
      // Assisted: quieter, slower, more time.
      assisted: { noise: 0.75, managerSpeed: 0.85, clock: 0.8, hideNoiseBar: false },
      standard: { noise: 1, managerSpeed: 1, clock: 1, hideNoiseBar: false },
      // Overtime: louder, faster, less time, and no noise bar on the HUD.
      overtime: { noise: 1.25, managerSpeed: 1.15, clock: 1.1, hideNoiseBar: true },
    },
  },
  clock: {
    startMinutes: 20 * 60 + 14,
    endMinutes: 24 * 60 + 9 * 60,
    minutesPerSecond: 0.4,
    taskJump: 40,
    caughtPenalty: 20,
    // Twist 3: game minutes the reply to the blank sender costs (twists.md 3).
    replyPenalty: 20,
  },
  // Q18: the first minute. Pressing Enter at the title does not cut to the
  // seat: the camera comes down from above and behind the desk over `seconds`,
  // the clock holds at 8:14 pm (CONFIG.clock.startMinutes) until it lands, the
  // first email arrives with the landing, and one ceiling panel goes out
  // inside the first minute. The path itself is src/vfx/openMove.js.
  intro: {
    // How long the camera move takes, in seconds. The brief asks for ~1.5-2 s:
    // an ease, not a cut. A movement key lands it at once; reduce motion makes
    // it a cut outright.
    seconds: 1.8,
    // Where the move starts, measured from the player's eye at the title click:
    // metres above it, metres behind it (the desk is in front), and the pitch
    // the opening shot looks down at the desk with, in radians.
    above: 2.6,
    behind: 2.4,
    pitch: -0.62,
    // How long the title overlay takes to fade out, in seconds. src/styles.css
    // carries the same number as --title-fade, and the overlay's fade runs from
    // the same click the move does.
    titleFade: 0.9,
    // Real seconds after the move lands that the first ceiling panel goes out.
    // The building's clock runs at CONFIG.clock.minutesPerSecond (0.4 a second
    // at standard difficulty), so eleven seconds is 4.4 clock minutes - well
    // inside the first minute, and long enough after the landing to be its own
    // beat rather than part of the move. One panel, once: the rest of the night
    // is Q11's seeded schedule (CONFIG.lighting.shutdown).
    firstPanelSeconds: 11,
  },
  // Hold-to-work: the key, how close you must stand, and the pulse it makes.
  interact: {
    key: 'KeyE',
    range: 2.2,
    pulseInterval: 0.5,
    workNoise: 5,
    ringRadius: 0.18,
    ringTube: 0.02,
    ringHeight: 1.35,
    ringColor: 0xe0a33c,
    ringOpacity: 0.9,
  },
  // Touch controls (M6): the numbers the phone layout runs on, read by
  // src/ui/TouchControls.js. The stick is floating - the touch point is the
  // origin - so these are distances from the finger, not pad positions.
  touch: {
    // How far the knob travels from the origin before it clamps, in CSS pixels.
    stickRadius: 56,
    // The fraction of the radius that reads as no movement at all, so a thumb
    // resting on the glass does not creep.
    deadZone: 0.2,
    // Pushing the stick past this multiple of the radius runs instead of walks:
    // the knob clamps at 1, so the drag has to go further, not the axis.
    sprintRatio: 1.35,
    // Multiplier on the look drag, in mouse pixels per finger pixel.
    lookScale: 1,
    // How long a tapped key (the torch) stays down, in milliseconds: long
    // enough for Game.pressed() to see the edge on the next frame.
    tapMs: 120,
  },
  // Gamepad support (Q3): the numbers the standard-mapping pad runs on, read by
  // src/core/Gamepad.js. The mapping itself (which button is which action) is
  // the module's GAMEPAD_BUTTONS / GAMEPAD_AXES tables, not a config number.
  gamepad: {
    // The fraction of the stick that reads as no input at all, so a resting
    // stick does not creep. The touch layer's stick uses the same figure.
    deadZone: 0.2,
    // Mouse pixels per frame at full right-stick deflection: the same units the
    // mouse's movementX/movementY arrive in, so the right stick and the mouse
    // share one sensitivity setting (Game scales both by it).
    lookSpeed: 22,
  },
  // The building: five floors, one lift, one night.
  building: {
    firstFloor: 1,
    lastFloor: 5,
  },
  // Q9: the two nights the title lets the player pick. `storageKey` is where
  // the choice is kept (localStorage, the same store the settings use, and a
  // key of its own - the remember key has four fixed fields and is night 1's).
  // The default is night 1: a player who has never picked gets the office.
  night: {
    storageKey: 'overtime.night.v1',
    default: 1,
    min: 1,
    max: 2,
    // Night 1 is the office, night 2 is the Annexe (src/world/layouts/night2/).
    annexe: 2,
  },
  // The building rearranges: when nobody is looking, a wall moves. Floor 1 is
  // the safe hub and never rearranges; the keys from cooldownSeconds down to
  // cellSize are the rearrangement rule's own numbers (src/world/Rearrange.js).
  rearrange: {
    cooldownSeconds: 20,
    minPlayerDistance: 8,
    maxPathRatio: 1.6,
    maxSwapsPerFloor: 12,
    cellSize: 2,
    // The lowest floor that rearranges: 1 is the safe hub.
    firstFloor: 2,
    // The scan is not run every frame: once per this many seconds at most.
    scanIntervalSeconds: 0.5,
    // The cells a wall must never land on: the lift, the hiding spots, the
    // task object, the player, the Manager and the Manager's patrol waypoints.
    protect: ['lift', 'hides', 'taskObject', 'player', 'manager', 'patrol'],
    // Twist 1's tell: no swap is ever applied on the floor the Manager stands
    // on. The building only moves when nobody is looking, and he is looking.
    blindFloor: true,
    // A floor that has not swapped for this long, because he stands on it,
    // settles and stops: cue.rearrange.stop, once (twists.md 3).
    stopCueSeconds: 40,
  },
  // Keycard levels 1..5. Level 1 is in your pocket at 8:14 pm; each filed task
  // raises it by one. A door or the lift opens when the level is at least the
  // floor's requirement — which is why level 1 opens floors 1 and 2 only.
  keycard: {
    startLevel: 1,
    maxLevel: 5,
    requiredLevel: { 1: 1, 2: 1, 3: 2, 4: 3, 5: 4 },
    // A refused door: a red light and a 2 m low tone, and it does not move.
    refusedNoiseRadius: 2,
    refusedToneHz: 110,
    refusedColor: 0xff2a2a,
    refusedFlashSeconds: 0.6,
  },
  // The lift: the only way between floors. The call button is silent, the
  // arrival dings at 10 m, the car takes 4 s per floor and cannot be cancelled.
  lift: {
    buttonId: 'lift',
    buttonHoldSeconds: 0.15,
    secondsPerFloor: 4,
    doorSeconds: 0.9,
    // Q16: the doors hold open this long on arrival, then shut again. It is
    // the pause before the close, not part of the ride: the 4 s per floor of
    // difference (secondsPerFloor) is the rule the tests pin and it is not
    // touched by this. 0 turns the hold off and the doors stay open.
    doorHoldSeconds: 0.8,
    rideStep: 1,
    callNoiseRadius: 0,
    arriveNoiseRadius: 10,
    clickNoiseRadius: 2,
    // Twist 2 (the shaft is one room): every call and every arrival dings
    // arriveNoiseRadius at the shaft on all five floors at once.
    dingEveryFloor: true,
    // floor -> chance that the first press at that stop does nothing but click
    failChance: { 4: 0.5 },
    clickSeconds: 0.25,
    clickColor: 0x8a7a3a,
    acceptedColor: 0x3c8f4f,
    acceptedFlashSeconds: 0.4,
    panelColor: 0x2a6f7a,
    doorColor: 0x1d2126,
    doorWidth: 1.6,
    doorHeight: 2.2,
    doorDepth: 0.12,
    panelWidth: 0.16,
    panelHeight: 0.24,
    panelDepth: 0.08,
    panelOffset: 0.75,
    panelY: 1.25,
  },
  // The room itself: slab, ceiling, walls, and the build budget.
  world: {
    wallHeight: 3,
    floorColor: 0x2a2f36,
    ceilingColor: 0x1a1d22,
    wallColor: 0x3b424c,
    buildBudgetMs: 30,
  },
  // The office shell (M7 look pass): what makes a room read as an office rather
  // than a grey box — the suspended ceiling grid, the painted dado, the steel
  // lift surround and the glazed screens. All in metres.
  shell: {
    // The suspended ceiling: steel T-bar rails on a 2 m module (one cell),
    // hanging this far below the ceiling plane.
    ceilingGridSpacing: 2,
    ceilingGridRail: 0.04,
    ceilingGridHeight: 0.06,
    // The module the carpet and the ceiling tiles repeat over, in metres: one
    // cell, so a tile lines up with the steel grid hung over it.
    tileModule: 2,
    // The painted dado: a darker band round every wall face, with a cap rail.
    dadoHeight: 1.05,
    dadoRail: 0.05,
    dadoThickness: 0.02,
    // The lift surround, in the lift cell's own frame. The opening is the half
    // width of the gap the leaves close over; the surround runs `margin` wider
    // than the door and `depth` deep, and the sill plate sits on the slab.
    liftFrameDepth: 0.06,
    liftOpening: 0.60,
    liftFrameMargin: 0.06,
    liftSill: 0.02,
    liftIndicator: { width: 0.36, height: 0.22, y: 2.55, bezel: 0.04 },
    // The glazed screens set against the walls of the upper floors: a glass
    // pane in a steel frame, its sill this far above the slab.
    glazing: { width: 1.5, height: 0.95, sill: 1.15, frame: 0.05, count: 2 },
    // The reception desk on floor 1: the counter in the lobby.
    reception: { width: 1.7, height: 1.11, depth: 0.7 },
  },
  // Floors 2-5 carry one task object each: the cabinet, the desk, the terminal, the pad.
  floorTask: {
    id: 'task-object',
    holdSeconds: 1.5,
    noiseRadius: 5,
    warmupSeconds: 0,
    dropSeconds: 1.5,
    pickupNoise: 0,
    width: 0.7,
    height: 0.95,
    depth: 0.5,
    color: 0x4a5058,
  },
  // Hiding (M3): two kinds of spot, the desk you get under and the server rack
  // you get inside. E within reach enters; E again leaves. The layout metas
  // carry a cell and no kind, so World alternates desk and rack down the list.
  hiding: {
    key: 'KeyE',
    reach: 2.2,
    // A noise this close to the spot gives it away and the Manager checks it.
    revealRadius: 2,
    // The camera height while hidden, in metres above the floor.
    cameraHeight: 0.65,
    kinds: ['desk', 'rack'],
    desk: { width: 1.2, height: 0.7, depth: 0.6, color: 0x30363d },
    rack: { width: 0.7, height: 1.8, depth: 0.8, color: 0x1c2228 },
  },
  // The torch (M3): a spotlight on the camera, a 30 degree cone either side of
  // the look direction (THREE's SpotLight angle is the half-angle, so the cone
  // is 60 degrees across), 8 m reach.
  // It burns 1 percent of battery a second, so a 100 percent cell lasts 100 s
  // - the M3 brief says both '1 percent a second' and '(90 s)'; the rate is the
  // number kept (see the report). F toggles it, R swaps in a spare, and the
  // swap is a 4 m noise event. With the torch on the Manager's sight range is
  // CONFIG.manager.torchSightRange while he faces the player.
  torch: {
    key: 'KeyF',
    swapKey: 'KeyR',
    color: 0xfff2cc,
    intensity: 30,
    range: 8,
    angleDegrees: 30,
    penumbra: 0.35,
    decay: 1.2,
    batteryPercent: 100,
    drainPerSecond: 1,
    spareBatteries: 2,
    swapNoiseRadius: 4,
  },
  // The lamps dim as the clock runs: the book's table, in minutes past midnight
  // (8:14 pm is 20*60+14). Between two rows the level is interpolated.
  lighting: {
    dimTable: [
      { minutes: 20 * 60 + 14, level: 1.0 },
      { minutes: 22 * 60 + 30, level: 0.8 },
      { minutes: 24 * 60, level: 0.6 },
      { minutes: 24 * 60 + 2 * 60, level: 0.45 },
      { minutes: 24 * 60 + 4 * 60, level: 0.3 },
      { minutes: 24 * 60 + 9 * 60, level: 0.3 },
    ],
    flickerBase: 0.85,
    flickerDepth: 0.15,
    flickerRate: 7,
    // Q11: how far the next panel's flicker phase sits from this one's, in
    // radians. A golden-ish step: no two panels pulse together, and it is the
    // same offset every run, so the room reads as fittings and not as a strobe.
    flickerPhaseStep: 2.4,
    hemiBase: 0.9,
    ambientBase: 0.7,
    // Q11: the panels die one at a time as the night runs. The 8:14 pm cut is a
    // sequence, not one fade (src/systems/Lighting.js: shutdownSchedule).
    shutdown: {
      // Panels of a floor that burn all night: the building is never pitch
      // black, the room keeps a step of light, and the buzz keeps a source.
      minLit: 1,
      // Where in the night the deaths fall, as a fraction of startMinutes ->
      // endMinutes: the first slot a fifth of the way in, the last at four
      // fifths, with a seeded jitter inside each slot. On a three-panel floor
      // (every floor of the building) that is two deaths, about 11:18 pm and
      // 7:07 am with seed 11.
      firstFraction: 0.2,
      lastFraction: 0.82,
      // Clock minutes a panel stutters before it dies - 30 s of real time at
      // the clock's 0.4 minutes a second.
      dyingMinutes: 12,
      // Stutter steps a second, how often a dying panel drops out at the end of
      // the window, and how far it drops when it does.
      stutterRate: 9,
      dropoutChance: 0.55,
      dropoutLevel: 0.1,
      // The room's light steps down this much per dead panel, and never below
      // ambientFloor of the clock's own level.
      ambientStep: 0.15,
      ambientFloor: 0.4,
      // The seeded shuffle that picks which panel dies first: the same seed
      // plays the same night.
      seed: 11,
    },
    // S1: the filing payoff. Every filed field steps the floor's lights down
    // one more step (Lighting.setFiledFields / filingDimFactor), and the steps
    // stop at `floor` so the floor is dim, never pitch black: 1, 0.94, 0.88,
    // 0.82, 0.76 and 0.70 from the fifth field on.
    filing: { stepPerField: 0.06, floor: 0.7, maxFields: 5 },
    // Q11: the buzz of the nearest lit panel. The loop is a positional voice,
    // so its volume is set when it starts: `bands` are the distance edges (m)
    // the player has to cross before it is restarted at the new distance.
    buzz: { range: 4.5, bands: [2, 2.8, 4] },
  },
  // The M1 task: the printer. One task per floor, in order.
  task: {
    announceRadius: 3,
    fileHoldSeconds: 1.5,
    terminalId: 'terminal',
    terminalWarmupSeconds: 0,
    terminalPickupNoise: 0,
    keycardGain: 1,
    // Twist 3 (optional): hold E at the terminal this long to reply to the
    // blank sender, and the noise that reply makes.
    replyHoldSeconds: 1.5,
    replyNoiseRadius: 18,
    // The second night: field 5 is already signed, so the hold is 1 s, not 3.
    signatureHoldNight2: 1,
    // Q9: the reply to the blank sender is night 1's story beat (the fifth
    // email has no sender). The Annexe's fifth email has one, so on night 2
    // the terminal offers no second action: 0 seconds is "never offered".
    replyNight2HoldSeconds: 0,
    printer: {
      id: 'printer',
      object: 'printer',
      holdSeconds: 4,
      noiseRadius: 14,
      warmupSeconds: 0.5,
      dropSeconds: 4.6,
      pickupNoise: 2,
      reward: 'report page 1',
    },
  },
  // The five story notes (docs/story/twists.md 2): one per floor, each read by
  // holding E once, in floor order, once that floor's task is done.
  notes: {
    id: 'note',
    holdSeconds: 0.6,
    // The laminated notice on the glass doors: the cell in front of floor 1's
    // lift doors, the one door the building has.
    receptionCell: { cx: 11, cz: 6 },
  },
  // S2: the desk drawers. One drawer in every desk and filing cabinet the
  // dressing places, and what is in it comes off the run's seeded table
  // (src/systems/DrawerLoot.js). A drawer is a short quiet hold, and a drawer
  // that stands within `clearance` metres of a job the player already holds E
  // on - the task object, the lift button, the note - is skipped, so a drawer
  // never shadows one. The phone a drawer sometimes holds rings with the
  // scripted phone's own 18 m noise (PHONE_NOISE_RADIUS in src/core/Game.js).
  drawer: {
    holdSeconds: 0.5,
    noiseRadius: 0,
    warmupSeconds: 0,
    pickupNoise: 0,
    clearance: 2.6,
  },
  // The four endings (twists.md 4): Ending D needs the player inside the
  // corner office on floor 5 at 9:00 am - within this many metres of the
  // floor-5 task cell centre.
  endings: {
    cornerOfficeRadius: 3,
  },
  // The second night (twists.md 5): one line of state, written at the ending
  // and read once at boot.
  remember: {
    key: 'overtime.remember',
  },
  // Q19: the night that can be left and picked up (src/systems/NightSave.js).
  // One small JSON object under `key`, written when the night changes (the
  // floor, a task filed, the keycard, a note) and deleted when the night ends.
  // Its own key: the picked night (overtime.night.v1), the remember line
  // (overtime.remember) and the best time are three other stores and none of
  // them is touched by this one.
  save: {
    key: 'overtime.save.v1',
    // A save written by another version of the game is ignored, not migrated.
    // R5: still 1. The night's record is an added, soft field - a v1 save
    // written before R5 (no `record` on it) still reads, its record at zero -
    // and bumping the version would make every save already on a player's
    // device read as no save at all, losing the night they left.
    version: 1,
    // The floors a save may name: the five either night has.
    minFloor: 1,
    maxFloor: 5,
    // How many holds a floor's note can have spent (floor 2's record has two).
    maxNoteStages: 2,
    // R5: the most a save's record may claim. A catch count above this, or a
    // loudest noise above this many metres, is held to it rather than killing
    // the save - the numbers are a guard on garbage, not a game rule. The
    // minutes lost are held to the night's own length (CONFIG.clock).
    maxCaught: 99,
    maxPeakNoise: 100,
  },
  // Grey-box props placed on floor 1, in world metres.
  props: {
    printer: {
      x: 25,
      z: 27,
      width: 0.8,
      height: 1.0,
      depth: 0.6,
      body: 0x4a5058,
      top: 0x353b42,
    },
    terminal: {
      x: 21,
      z: 27,
      width: 0.6,
      height: 0.9,
      depth: 0.4,
      body: 0x3b424c,
      screen: 0x2a6f7a,
    },
    page: {
      width: 0.21,
      height: 0.297,
      y: 0.01,
      offsetX: 0.5,
      color: 0xe8e6df,
    },
  },
  caught: {
    screenSeconds: 2,
    lineCount: 4,
  },
  // The guide marker: the glowing chevron that floats ahead of the player and
  // points at the current objective. The maths is src/systems/Guide.js, the
  // mesh is src/vfx/GuideMarker.js. It is a piece of HUD in the world: unlit,
  // additive, drawn over the scene, and it collides with nothing and is silent.
  guide: {
    enabled: true,
    // Metres ahead of the player, along their facing, and how high it floats.
    distance: 2.4,
    height: 1.15,        // chest height (the eye is CONFIG.player.eyeHeight)
    // The arrow: a small cone on its side, its nose on the goal.
    arrowRadius: 0.075,
    arrowLength: 0.3,
    arrowSegments: 10,
    // The ring around it: a hoop that always faces the player.
    ringRadius: 0.3,
    ringTube: 0.014,
    ringSegments: 6,
    ringRadialSegments: 36,
    // Additive and unlit, so it glows and never reads as a prop.
    color: 0x8ff0d8,
    ringColor: 0x4fb8a6,
    // Dimmer than the first pass: the additive arrow sat above the bloom
    // threshold and washed the middle of the screen in a teal haze.
    opacity: 0.45,
    ringOpacity: 0.28,
    // Gentle bob, in metres and radians per second.
    bobAmplitude: 0.045,
    bobSpeed: 2.2,
    // Fade in and out over this long, so it never pops when a screen opens.
    fadeSeconds: 0.18,
    minStrength: 0.001,
    // Drawn after the vfx layer (its ripples sit at 1).
    renderOrder: 10,
  },
  // Q13: the ceiling CCTV domes. A small dome hung under the ceiling on a few
  // floor cells, its lens turning to face the player as they walk, and a tiny
  // LED that is the tell: red while the Manager is on this floor, amber while
  // he is not. It is a tell and nothing else - no collision, no noise, no
  // light, no shadow, and it never touches the Manager (it reads the same
  // manager.floor / floorNumber the HUD already shows). Geometry is built in
  // src/world/Kit.js (cctvBodyGeometry / cctvHeadGeometry), placed and turned
  // in src/world/World.js (buildCctv / updateCctv).
  cctv: {
    enabled: true,
    // How many domes a floor carries. Spread as far apart as the floor allows,
    // and never on a lamp cell (the lamp hangs there).
    count: 4,
    // How far under the ceiling the dome's mount plane hangs, in metres.
    drop: 0.02,
    // The body: a flange against the ceiling and the housing skirt below it.
    sides: 8,
    flangeRadius: 0.2,
    flangeHeight: 0.03,
    skirtRadius: 0.155,
    skirtHeight: 0.1,
    // The head: the lens ball, the barrel in front of it and the LED dot.
    headRadius: 0.1,
    headSegments: 8,
    headRows: 5,
    headOffset: 0.16,      // how far below the mount plane the head's pivot is
    barrelRadius: 0.045,
    barrelLength: 0.06,
    barrelSides: 6,
    ledRadius: 0.018,
    ledSegments: 6,
    ledRows: 3,
    // The colours. `ledRed` is the Manager on your floor, `ledAmber` that he is
    // not. `lensColor` is the vertex colour of everything on the head that is
    // not the LED, so the LED is the only part that carries the state colour.
    ledRed: 0xff2a1c,
    ledAmber: 0xffa21a,
    lensColor: 0x14181c,
    bodyColor: 0x2b3038,
    bodyRoughness: 0.5,
    bodyMetalness: 0.45,
    // The turn. The head looks at the player's eye, clamped so it never swings
    // past straight down (it hangs from the ceiling, so it only ever looks
    // down) and `yawLimit` caps the swivel. `turnSeconds` is the smoothing: the
    // head eases onto the player instead of snapping.
    lookHeight: 1.6,       // CONFIG.player.eyeHeight: the point it aims at
    pitchLimit: 1.2,       // radians either side of level (0 = straight ahead)
    yawLimit: Math.PI,     // radians either side (a full swivel)
    turnSeconds: 0.1,
    // A dome nearer than this to the player's eye is aimed at level, not at a
    // zero-length vector (the player standing directly under it).
    minDistance: 0.05,
  },
  // Q17, the building's own paperwork: the desk monitors' screens, the
  // noticeboard of the building's rules and the badge reader beside the lift
  // door. Small, quiet dressing that makes the place feel administered.
  //
  // The geometry is built in src/world/Kit.js (noticeboardGeometry /
  // badgeReaderGeometry), the two canvas textures in src/vfx/paperwork.js
  // (monitorAtlasTexture / noticeboardTexture), and everything is placed and
  // driven from src/world/World.js (buildMonitorScreens / buildNoticeboard /
  // buildBadgeReader / updateBadgeReader). None of it blocks a cell, casts a
  // light, makes a noise field or touches the Manager: it is dressing.
  paperwork: {
    enabled: true,
    // The message quad on a monitor's screen, in metres. The kit's monitor is
    // 0.55 x 0.34 with a 0.5 x 0.29 screen face set into its +Z side at 0.25
    // up, so the quad sits a hair in front of that face, a shade inside its
    // edges. `tint` dims the unlit screen so it reads as a screen in a dark
    // office rather than a lamp.
    screen: {
      width: 0.46,
      height: 0.26,
      offset: 0.0275,     // how far in front of the monitor's origin the quad is
      bodyHeight: 0.25,   // how high up the monitor's own body the quad sits
      tint: 0x99a3ac,
    },
    // The noticeboard: hung on a free wall face near the lift.
    board: {
      width: 0.86,
      height: 1.08,
      depth: 0.03,
      hangHeight: 1.32,   // the centre of the board above the slab
    },
    // The badge reader: a plate beside the lift door, at hand height.
    badge: {
      width: 0.1,
      height: 0.14,
      depth: 0.03,
      hangHeight: 1.15,
      bodyColor: 0x1b1e22,
      faceColor: 0x2c3238,
      ledColor: 0x8a2b2b,
      // How near the Manager has to come for it to read a badge, in metres,
      // and how long it stays quiet after a beep, in seconds. Edge-triggered
      // and time-gated (src/world/BadgeReader.js): he has to walk into the
      // radius, and the beep has to have finished, before it reads again.
      //
      // 2.2 m is a small radius - the lift lobby. The reader hangs on a wall
      // face of the lobby and the lift is an open cell in the middle of it, so
      // a tighter radius would never reach the floor he actually walks on. His
      // patrol passes inside it on floors 3 and 4 of the first building and on
      // Theatre and Records of the second; on the other floors it is the frame
      // he walks into the lobby on, chasing or looking for you.
      radius: 2.2,
      cooldownSeconds: 3,
    },
  },
  // Q14, the open-plan cubicles. A fabric partition screen about a metre tall
  // that stands on the edge of its cell, so a floor reads as an open-plan
  // office and the player can duck behind a screen and out of the Manager's
  // line of sight. The cells are the layout's (`partitions` in the floor meta),
  // the geometry is built in src/world/Kit.js (partitionScreenGeometry) and
  // instanced once per floor in src/world/World.js (buildPartitions).
  cubicles: {
    enabled: true,
    // The screen: ~1 m tall, so it clears the desk tops (0.75 m) and reads as a
    // cubicle divider, and stays under the eye line (1.6 m) so you can still
    // see the room over it.
    height: 1.0,          // the fabric panel
    railHeight: 0.05,     // the cap rail on top of it: the whole screen is 1.05 m
    width: 1.86,          // a 2 m cell, less a 7 cm gap at each end
    thickness: 0.06,
    footWidth: 0.12,      // the two feet that stand it on the carpet
    footDepth: 0.34,
    // The look: a blue-grey wool screen in a pale frame. Both are vertex
    // colours on one geometry, so the whole floor's screens are one material
    // and one draw call.
    fabricColor: 0x4a5a68,
    frameColor: 0x9aa5b1,
    roughness: 0.95,
    metalness: 0.05,
    // The ceiling on one screen's geometry, in triangles: five boxes is 60.
    maxTriangles: 100,
  },
  // The look (M4): the renderer, the post chain and the quality presets. Every
  // number the render module uses is here; src/render/** reads them and keeps
  // no copy (design book chapters 24, 25 and 34).
  render: {
    // The preset the game starts on. Settings.js has no 'quality' key yet, so
    // this is the one that applies; the day the store has one, it wins - see
    // resolveQualityName() in src/render/presets.js. A ?quality=low|medium|high
    // URL parameter wins over both and switches the adaptation below off.
    quality: 'medium',

    // Adaptive boot quality (the M4 fix for the slow first frame loop). The
    // game takes the median of its first `sampleFrames` frame times and drops
    // to `dropTo` when that median is over frameBudgetMs. A renderer that
    // reports itself as software (SwiftShader, llvmpipe, Mesa offscreen) boots
    // at `dropTo` straight away, because it cannot hold the budget at all.
    adaptive: {
      sampleFrames: 12,
      dropTo: 'low',
      softwareRenderer: true,
    },

    // WebGLRenderer: ACES filmic tone mapping at exposure 2, sRGB output, the
    // device pixel ratio capped at 2, MSAA 4x on the scene target. Exposure
    // was 1 at v0.5.0: ACES has a hard toe, so the linear values the dark
    // materials and the fog leave (0.005 - 0.02) came out around 2.6x darker
    // than they went in and the office read as black.
    toneMappingExposure: 1.5,
    pixelRatioCap: 2,
    msaaSamples: 4,
    // The ceiling lamps (src/systems/Lighting.js): the PointLight intensity in
    // candela and the distance in metres at which the falloff reaches zero -
    // the look book's 18 m reach, at the book's 2.7 m height. The light's own
    // default of 45 cd left the room black once ACES was in the chain; 160 cd
    // gives pools of light the player can read a room by.
    // decay 1.3 instead of three's default 2: a flatter falloff keeps the wall
    // beside a lamp from blowing out while the middle of the room stays lit.
    lamps: { intensity: 45, distance: 18, decay: 1.2 },

    // The floor under the pixel ratio, so a preset with a tiny resolution
    // scale can never ask for a zero-sized buffer.
    minPixelRatio: 0.1,
    background: 0x05070a,
    // FogExp2 over the whole building. density is the 8:14 pm value and
    // maxDensity the 9:00 am value: the vfx layer ramps between them with the
    // clock (src/vfx/fog.js, the book's 0.035 - 0.070).
    fog: { color: 0x05070a, density: 0.035, maxDensity: 0.07 },

    // Shadows: one shadow-casting light (the torch), PCFSoft. The map size is
    // per preset (1024 on medium, 2048 on high); the torch's shadow camera
    // covers the torch's 8 m reach.
    shadow: {
      near: 0.1,
      far: 12,
      bias: -0.0008,
      normalBias: 0.02,
    },

    // Post chain, in order: scene -> ao -> bloom -> film (grain + vignette)
    // -> grade -> output. Each block is that pass's numbers.
    ao: {
      // Half resolution: the occlusion target is half the scene buffer in
      // each direction, then blurred back up.
      resolutionScale: 0.5,
      // The sampling radius as a fraction of the frame height, so the effect
      // looks the same at every resolution.
      radiusFraction: 0.012,
      // Was 0.9 at v0.5.0: on the high preset the occlusion pass stacked on
      // top of the ACES toe and took the last of the light out of the corners.
      intensity: 0.55,
      // Metres: a neighbour nearer than this does not count as an occluder,
      // and the occlusion ramps in over `falloff`.
      bias: 0.02,
      falloff: 0.35,
      // Metres: fade the occlusion out far from the camera.
      fadeStart: 8,
      fadeEnd: 20,
      // Depth taps per pixel.
      samples: 8,
    },
    // UnrealBloomPass: strength 0.35, radius 0.6. The threshold is where a
    // pixel starts to glow, in linear light - the lamps and the torch.
    bloom: { strength: 0.35, radius: 0.6, threshold: 0.8 },
    // Grain: 4 percent, stepped at 24 per second so it does not shimmer with
    // the frame rate. cellSize is the speck size in device pixels.
    grain: { amount: 0.008, cellSize: 1, framesPerSecond: 24 },
    // Vignette: 10 percent darkening at the corners, starting at 45 percent
    // of the way out from the centre. Was 15 percent at v0.5.0, which on a
    // dark frame is a fifth of the light gone where the corridor is.
    vignette: { amount: 0.1, inner: 0.45 },
    // The colour grade: lift and gain, contrast around mid grey, saturation,
    // then a tint. Cool shadows, a little less colour, a little more contrast.
    grade: { contrast: 1.06, saturation: 0.94, lift: 0, gain: 1, pivot: 0.18, tint: [0.98, 1.0, 1.06] },

    // The frame budget the readout is measured against: 16.6 ms at 1080p,
    // under 120 draw calls per floor, over the last 60 frames.
    frameBudgetMs: 16.6,
    drawCallBudget: 120,
    frameSamples: 60,

    // Low / Medium / High. `post` names the effect passes that are on (the
    // colour grade is on in all three); `shadows` is 'baked' (no dynamic
    // shadow) or 'torch' (the torch casts one) at `shadowMapSize`;
    // `pointLights` is how many of the floor's lamps stay lit; `textureSize`
    // is the largest texture the preset may ask for.
    presets: {
      low: {
        resolutionScale: 0.7,
        shadows: 'baked',
        shadowMapSize: 1024,
        post: [],
        pointLights: 2,
        textureSize: 512,
        // No MSAA on the scene target: the 4x half-float target is the most
        // expensive thing in a software-rasterised frame (250 ms against
        // 366 ms a frame on SwiftShader, measured the same way).
        msaaSamples: 0,
      },
      medium: {
        resolutionScale: 1,
        shadows: 'torch',
        shadowMapSize: 1024,
        post: ['bloom', 'grain', 'vignette'],
        pointLights: 4,
        textureSize: 1024,
        msaaSamples: 4,
      },
      high: {
        resolutionScale: 1,
        shadows: 'torch',
        shadowMapSize: 2048,
        post: ['ao', 'bloom', 'grain', 'vignette'],
        pointLights: 4,
        textureSize: 2048,
        msaaSamples: 4,
      },
    },
  },
};

/**
 * The multipliers for a difficulty setting, as a pure function: the one place
 * the difficulty level becomes gameplay numbers.
 *
 *   noise        scales every noise radius the player makes
 *   managerSpeed scales the Manager's patrol, investigate and chase speeds
 *   clock        scales the clock's minutes per second
 *   hideNoiseBar true when the HUD noise bar is hidden (Overtime)
 *
 * A setting that is missing or is not one of the three levels gives the
 * fallback level's numbers, so a corrupt save can never change the game.
 * @param {unknown} setting 'assisted' | 'standard' | 'overtime'
 * @returns {{level: string, noise: number, managerSpeed: number, clock: number, hideNoiseBar: boolean}}
 */
export function difficultyMultipliers(setting) {
  const { levels, fallback } = CONFIG.difficulty;
  const key = typeof setting === 'string' && levels[setting] ? setting : fallback;
  return { level: key, ...levels[key] };
}
