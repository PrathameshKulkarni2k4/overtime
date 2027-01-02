/**
 * Night 2 — the dressing plans for the second building.
 *
 * The first night's plans live in World.js, keyed by the floor's name. Night 2's
 * floors carry their own plan in the layout meta (`meta.dressing`), so the
 * second building is dressed from the layout files and World.js's DRESSING table
 * — the first night's look — is left exactly as it is.
 *
 * A plan is a list of anchors, never a position: the same anchors the first
 * night uses (lamp, liftDoor, lift, task, open, onDesk, doorway, wall,
 * wallBase), so World.placeProps() resolves every cell off the map.
 *
 * Every prop id here is one of the twenty-eight in Kit.js — the kit is the
 * environment artist's; this file only places their ids.
 */

/** The architectural dressing every room gets: frames, sign, clock, skirting. */
export const NIGHT_2_ARCHITECTURE = [
  { type: 'doorFrame', anchor: 'doorway' },
  { type: 'exitSign', anchor: 'liftDoor' },
  { type: 'wallClock', anchor: 'wall', count: 2 },
  { type: 'skirting', anchor: 'wallBase' },
];

/**
 * Triage — the waiting room. Benches and a cooler by the lift, the triage desk
 * on its task cell, chairs and clipboards through the cubicles.
 */
export const TRIAGE_DRESSING = [
  ...NIGHT_2_ARCHITECTURE,
  { type: 'ceilingLamp', anchor: 'lamp' },
  { type: 'liftDoor', anchor: 'liftDoor' },
  { type: 'sofa', anchor: 'lift', count: 2 },
  { type: 'waterCooler', anchor: 'lift', count: 1 },
  { type: 'plant', anchor: 'lift', count: 1 },
  { type: 'coatStand', anchor: 'lift', count: 1 },
  { type: 'bin', anchor: 'lift', count: 1 },
  { type: 'desk', anchor: 'task', count: 1 },
  // Q17: the open-plan desks go up BEFORE the onDesk rows, as they do on every
  // other floor. The onDesk anchor only dresses a desk that is already placed,
  // so with the desk row last this floor got a chair, a monitor, a keyboard and
  // a mug on the one triage desk and nothing on the four open-plan ones — one
  // monitor on the floor, where the paperwork needs three.
  { type: 'desk', anchor: 'open', count: 4 },
  { type: 'officeChair', anchor: 'onDesk', count: 5 },
  { type: 'monitor', anchor: 'onDesk', count: 4 },
  { type: 'keyboard', anchor: 'onDesk', count: 4 },
  { type: 'mug', anchor: 'onDesk', count: 4 },
  { type: 'paperStack', anchor: 'onDesk', count: 3 },
  { type: 'stickyNote', anchor: 'onDesk', count: 3 },
  { type: 'sofa', anchor: 'open', count: 2 },
  { type: 'whiteboard', anchor: 'open', count: 1 },
  { type: 'printer', anchor: 'open', count: 1 },
  { type: 'filingCabinet', anchor: 'open', count: 2 },
  { type: 'cardboardBox', anchor: 'open', count: 2 },
  { type: 'floorLamp', anchor: 'open', count: 1 },
  { type: 'fireExtinguisher', anchor: 'open', count: 1 },
  { type: 'bin', anchor: 'open', count: 2 },
  { type: 'cableRun', anchor: 'open', count: 1 },
];

/**
 * Ward — the bays. The task is the drug trolley at the end of the ward, the
 * bays are rows of desks, and the side rooms hold the cabinets and the boxes.
 */
export const WARD_DRESSING = [
  ...NIGHT_2_ARCHITECTURE,
  { type: 'ceilingLamp', anchor: 'lamp' },
  { type: 'liftDoor', anchor: 'liftDoor' },
  { type: 'desk', anchor: 'task', count: 1 },
  { type: 'filingCabinet', anchor: 'task', count: 2 },
  { type: 'cardboardBox', anchor: 'task', count: 1 },
  { type: 'waterCooler', anchor: 'lift', count: 1 },
  { type: 'plant', anchor: 'lift', count: 1 },
  { type: 'coatStand', anchor: 'lift', count: 1 },
  { type: 'desk', anchor: 'open', count: 6 },
  { type: 'officeChair', anchor: 'onDesk', count: 6 },
  { type: 'monitor', anchor: 'onDesk', count: 6 },
  { type: 'phone', anchor: 'onDesk', count: 2 },
  { type: 'keyboard', anchor: 'onDesk', count: 6 },
  { type: 'mug', anchor: 'onDesk', count: 6 },
  { type: 'paperStack', anchor: 'onDesk', count: 4 },
  { type: 'stickyNote', anchor: 'onDesk', count: 4 },
  { type: 'filingCabinet', anchor: 'open', count: 3 },
  { type: 'cardboardBox', anchor: 'open', count: 3 },
  { type: 'whiteboard', anchor: 'open', count: 1 },
  { type: 'printer', anchor: 'open', count: 1 },
  { type: 'bin', anchor: 'open', count: 2 },
  { type: 'fireExtinguisher', anchor: 'open', count: 1 },
  { type: 'floorLamp', anchor: 'open', count: 1 },
  { type: 'cableRun', anchor: 'open', count: 1 },
];

/**
 * Theatre — the big room with the table in it. Sparse on purpose: the theatre
 * itself is nearly empty, and the clutter is in the side rooms.
 */
export const THEATRE_DRESSING = [
  ...NIGHT_2_ARCHITECTURE,
  { type: 'ceilingLamp', anchor: 'lamp' },
  { type: 'liftDoor', anchor: 'liftDoor' },
  { type: 'desk', anchor: 'task', count: 1 },
  { type: 'monitor', anchor: 'onDesk', count: 1 },
  { type: 'keyboard', anchor: 'onDesk', count: 1 },
  { type: 'paperStack', anchor: 'onDesk', count: 1 },
  { type: 'desk', anchor: 'open', count: 4 },
  { type: 'officeChair', anchor: 'onDesk', count: 5 },
  { type: 'monitor', anchor: 'onDesk', count: 4 },
  { type: 'keyboard', anchor: 'onDesk', count: 4 },
  { type: 'mug', anchor: 'onDesk', count: 4 },
  { type: 'stickyNote', anchor: 'onDesk', count: 3 },
  { type: 'filingCabinet', anchor: 'open', count: 2 },
  { type: 'cardboardBox', anchor: 'open', count: 3 },
  { type: 'whiteboard', anchor: 'open', count: 1 },
  { type: 'waterCooler', anchor: 'open', count: 1 },
  { type: 'plant', anchor: 'open', count: 1 },
  { type: 'bin', anchor: 'open', count: 2 },
  { type: 'floorLamp', anchor: 'open', count: 2 },
  { type: 'fireExtinguisher', anchor: 'open', count: 1 },
  { type: 'cableRun', anchor: 'open', count: 1 },
];

/**
 * Pharmacy — the dispensary. Cabinets and boxes crowd the task cell, and the
 * aisles between the stacks are left clear.
 */
export const PHARMACY_DRESSING = [
  ...NIGHT_2_ARCHITECTURE,
  { type: 'ceilingLamp', anchor: 'lamp' },
  { type: 'liftDoor', anchor: 'liftDoor' },
  { type: 'filingCabinet', anchor: 'task', count: 4 },
  { type: 'cardboardBox', anchor: 'task', count: 3 },
  { type: 'bookshelf', anchor: 'task', count: 1 },
  { type: 'desk', anchor: 'task', count: 1 },
  { type: 'waterCooler', anchor: 'lift', count: 1 },
  { type: 'plant', anchor: 'lift', count: 1 },
  { type: 'desk', anchor: 'open', count: 3 },
  { type: 'officeChair', anchor: 'onDesk', count: 4 },
  { type: 'monitor', anchor: 'onDesk', count: 3 },
  { type: 'keyboard', anchor: 'onDesk', count: 3 },
  { type: 'mug', anchor: 'onDesk', count: 3 },
  { type: 'paperStack', anchor: 'onDesk', count: 4 },
  { type: 'stickyNote', anchor: 'onDesk', count: 3 },
  { type: 'filingCabinet', anchor: 'open', count: 4 },
  { type: 'cardboardBox', anchor: 'open', count: 4 },
  { type: 'printer', anchor: 'open', count: 1 },
  { type: 'bin', anchor: 'open', count: 2 },
  { type: 'coatStand', anchor: 'open', count: 1 },
  { type: 'floorLamp', anchor: 'open', count: 1 },
  { type: 'fireExtinguisher', anchor: 'open', count: 1 },
  { type: 'cableRun', anchor: 'open', count: 1 },
];

/**
 * Records — the archive on the top floor. The shelves run in stacks through the
 * south band; the task cell is the desk the file is pulled from.
 */
export const RECORDS_DRESSING = [
  ...NIGHT_2_ARCHITECTURE,
  { type: 'ceilingLamp', anchor: 'lamp' },
  { type: 'liftDoor', anchor: 'liftDoor' },
  { type: 'filingCabinet', anchor: 'task', count: 3 },
  { type: 'bookshelf', anchor: 'task', count: 2 },
  { type: 'desk', anchor: 'task', count: 1 },
  { type: 'paperStack', anchor: 'onDesk', count: 2 },
  { type: 'desk', anchor: 'open', count: 4 },
  { type: 'officeChair', anchor: 'onDesk', count: 5 },
  { type: 'monitor', anchor: 'onDesk', count: 4 },
  { type: 'phone', anchor: 'onDesk', count: 1 },
  { type: 'keyboard', anchor: 'onDesk', count: 4 },
  { type: 'mug', anchor: 'onDesk', count: 4 },
  { type: 'stickyNote', anchor: 'onDesk', count: 4 },
  { type: 'bookshelf', anchor: 'open', count: 3 },
  { type: 'filingCabinet', anchor: 'open', count: 3 },
  { type: 'cardboardBox', anchor: 'open', count: 3 },
  { type: 'whiteboard', anchor: 'open', count: 1 },
  { type: 'bin', anchor: 'open', count: 2 },
  { type: 'coatStand', anchor: 'open', count: 1 },
  { type: 'floorLamp', anchor: 'open', count: 1 },
  { type: 'fireExtinguisher', anchor: 'open', count: 1 },
];
