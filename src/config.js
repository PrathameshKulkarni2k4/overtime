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
  },
  clock: {
    startMinutes: 20 * 60 + 14,
    endMinutes: 24 * 60 + 9 * 60,
    minutesPerSecond: 0.4,
    taskJump: 40,
    caughtPenalty: 20,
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
  // The building: five floors, one lift, one night.
  building: {
    firstFloor: 1,
    lastFloor: 5,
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
    rideStep: 1,
    callNoiseRadius: 0,
    arriveNoiseRadius: 10,
    clickNoiseRadius: 2,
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
  // The grey-box room itself: slab, ceiling, walls, and the build budget.
  world: {
    wallHeight: 3,
    floorColor: 0x2a2f36,
    ceilingColor: 0x1a1d22,
    wallColor: 0x3b424c,
    buildBudgetMs: 30,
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
  // A hiding spot: a low desk you can get under.
  hideSpot: {
    width: 1.2,
    height: 0.7,
    depth: 0.6,
    color: 0x30363d,
  },
  // The M1 task: the printer. One task per floor, in order.
  task: {
    announceRadius: 3,
    fileHoldSeconds: 1.5,
    terminalId: 'terminal',
    terminalWarmupSeconds: 0,
    terminalPickupNoise: 0,
    keycardGain: 1,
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
};
