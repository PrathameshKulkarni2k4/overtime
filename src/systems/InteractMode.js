/**
 * The hold-to-interact option (settings key 'holdToInteract').
 *
 * In 'hold' mode the player keeps the key down for the whole job. In 'toggle'
 * mode one press latches the job on and a second press lets go. The latch is
 * dropped whenever the press went to hiding, the player is hidden, or there is
 * nothing left in reach — so a latch can never carry across a room.
 */

/**
 * The latch state after one frame.
 * @param {{toggleMode: boolean, latch: boolean, ePress: boolean,
 *          togglePress: boolean, hidden: boolean, hasTarget: boolean}} s
 * @returns {boolean}
 */
export function nextLatch(s) {
  const { toggleMode, latch, ePress, togglePress, hidden, hasTarget } = s;
  if (!toggleMode) return false;
  if (hidden || togglePress) return false;   // the press went to hiding
  if (ePress) return hasTarget ? !latch : false;
  if (!hasTarget) return false;              // walked away from the target
  return latch;
}

/**
 * Whether the interact and task systems are told the key is held this frame.
 * @param {{toggleMode: boolean, latch: boolean, eDown: boolean,
 *          togglePress: boolean, hidden: boolean}} s
 * @returns {boolean}
 */
export function holdingFor(s) {
  const { toggleMode, latch, eDown, togglePress, hidden } = s;
  if (hidden) return false;
  return toggleMode ? latch : (eDown && !togglePress);
}
