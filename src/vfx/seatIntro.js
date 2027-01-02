/**
 * Q18 — the first minute: the title screen drops into the seat.
 *
 * One smooth move, no cut. The camera starts above and behind the chair the
 * night is played from, and comes down into it (eased in and out, so it is
 * still at the top on the first frame and exactly at the seat on the last).
 * While it settles, three beats land in order:
 *
 *   clock  the wall clock ticks - SEAT_INTRO.ticks of them, the last one on the
 *          8:14 pm the night starts at (Game holds the clock while the move is
 *          playing, so the readout is 8:14 pm throughout and then runs)
 *   panel  the first ceiling panel goes out (Q11's shutdown: Game brings the
 *          first panel's death minute forward, Lighting.update puts it out)
 *   mail   the first email arrives (Q15's delivery: the ping and the counter)
 *
 * The move is deterministic: pure easing and a fixed beat table, no random
 * number anywhere and no timer of its own. It plays once per page - a second start() (a second
 * Enter, a replay) does nothing - and it never locks anything: the player can
 * still move and look all the way through, and the offset it hands back is
 * exactly zero from the frame the move ends on, so the first frame of ordinary
 * play sees the ordinary eye.
 *
 * Usage, from the wiring (Game.js):
 *
 *   this.seatIntro = createSeatIntro();
 *   // in startNight():
 *   this.seatIntro.start({ yaw: this.player.yaw });
 *   // once a frame, after the Player has written the camera:
 *   const beats = this.seatIntro.update(dt);
 *   camera.position.x += this.seatIntro.offset.x;   // ...y, z, and rotation.x += pitch
 */

/**
 * How long the move takes, in seconds. Its own number: it is not the lift's
 * 4 s per floor (CONFIG.lift.secondsPerFloor) and it moves nothing else.
 */
export const SEAT_INTRO_SECONDS = 3.5;

/**
 * The move's own numbers. Everything is a fraction of the move (0..1) or a
 * metre / radian relative to the seat, so the whole sequence is one table.
 *
 *   seconds     how long the move takes, in seconds
 *   from.up     how far above the eye the camera starts, in metres
 *   from.back   how far behind the seat it starts, in metres
 *   from.pitch  how far it looks down at the first frame, in radians
 *   sway        the deterministic drift on the way down, in metres (0 at both ends)
 *   ticks       how many times the wall clock ticks during the move
 *   clockBeat   the fraction the last tick lands on - 8:14 pm
 *   panelBeat   the fraction the first ceiling panel goes out on
 *   mailBeat    the fraction the first email arrives on
 */
export const SEAT_INTRO = Object.freeze({
  seconds: SEAT_INTRO_SECONDS,
  from: Object.freeze({ up: 1.45, back: 0.85, pitch: -0.42 }),
  sway: 0.035,
  ticks: 4,
  clockBeat: 0.5,
  panelBeat: 0.62,
  mailBeat: 0.85,
});

/**
 * Ease in and out: slow at both ends, quickest in the middle. The one curve the
 * move uses, so the camera never starts or stops with a jolt.
 * @param {number} t 0..1
 * @returns {number} 0..1
 */
export function easeInOut(t) {
  const x = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
  return x * x * (3 - 2 * x);
}

/**
 * The beat table as fractions of the move: one tick per slot up to clockBeat,
 * then the panel, then the mail.
 * @param {object} [cfg] a SEAT_INTRO-shaped table
 * @returns {{ticks:number[], panel:number, mail:number}}
 */
export function beatTable(cfg = SEAT_INTRO) {
  const count = Math.max(1, Math.floor(cfg.ticks));
  const ticks = [];
  for (let i = 0; i < count; i++) ticks.push((cfg.clockBeat * (i + 1)) / count);
  return { ticks, panel: cfg.panelBeat, mail: cfg.mailBeat };
}

/**
 * The first minute, as a small state machine with no scene, no clock and no
 * player of its own: it hands back an offset and a list of beats, and the
 * wiring does the rest.
 * @param {object} [options] overrides for SEAT_INTRO
 * @returns {object} the intro
 */
export function createSeatIntro(options = {}) {
  const cfg = { ...SEAT_INTRO, ...options };
  const seconds = Number(cfg.seconds) > 0 ? Number(cfg.seconds) : SEAT_INTRO_SECONDS;
  const table = beatTable(cfg);

  /** The offset the wiring adds to the seat, in metres and radians. */
  const offset = { x: 0, y: 0, z: 0, pitch: 0 };

  let started = false;
  let finished = false;
  let elapsed = 0;
  let ticksDone = 0;
  let panelDone = false;
  let mailDone = false;
  // The seat's backward direction, read once at the start from the player's yaw.
  let backX = 0;
  let backZ = 1;

  /**
   * Write the offset for the progress reached so far. At rest - before the
   * move, and from the frame it ends on - every number is exactly 0.
   */
  function place() {
    const t = started && !finished ? Math.min(1, elapsed / seconds) : 1;
    const rest = 1 - easeInOut(t);
    if (!started || finished || rest <= 0) {
      offset.x = 0;
      offset.y = 0;
      offset.z = 0;
      offset.pitch = 0;
      return;
    }
    // A deterministic drift on the way down (zero at both ends, so it can never
    // leave a camera offset behind).
    const sway = cfg.sway * rest * Math.sin(t * Math.PI * 2);
    offset.x = backX * cfg.from.back * rest;
    offset.y = cfg.from.up * rest + sway;
    offset.z = backZ * cfg.from.back * rest;
    offset.pitch = cfg.from.pitch * rest;
  }

  /** Fire the beats the move has reached, each exactly once, in order. */
  function collect(t) {
    const fired = [];
    while (ticksDone < table.ticks.length && t >= table.ticks[ticksDone]) {
      ticksDone += 1;
      fired.push('clock');
    }
    if (!panelDone && t >= table.panel) {
      panelDone = true;
      fired.push('panel');
    }
    if (!mailDone && t >= table.mail) {
      mailDone = true;
      fired.push('mail');
    }
    return fired;
  }

  return {
    /** True while the move is playing. The wiring holds the clock on it. */
    get active() {
      return started && !finished;
    },
    /** True once start() has run - the move plays once per page. */
    get started() {
      return started;
    },
    /** True once the move has run out. */
    get finished() {
      return finished;
    },
    /** Seconds of the move played so far. */
    get elapsed() {
      return elapsed;
    },
    /** How long the move takes, in seconds. */
    get seconds() {
      return seconds;
    },
    /** 0..1 through the move; 0 before it starts, 1 once it has ended. */
    get progress() {
      if (!started) return 0;
      if (finished) return 1;
      return Math.min(1, elapsed / seconds);
    },
    /** How many times the wall clock has ticked in the move so far. */
    get ticks() {
      return ticksDone;
    },
    /** Which beats have landed: { clock: n, panel: bool, mail: bool }. */
    get fired() {
      return { clock: ticksDone, panel: panelDone, mail: mailDone };
    },
    /** { x, y, z, pitch } to add to the seat: exactly 0 when the move is not playing. */
    offset,

    /**
     * Start the move. Safe to call twice and safe after it has finished: only
     * the first call starts it, so a second Enter can never replay it.
     * @param {{yaw?: number}} [opts] the yaw the player faces at the seat
     * @returns {boolean} true when this call started the move
     */
    start({ yaw = Math.PI } = {}) {
      if (started) return false;
      started = true;
      finished = false;
      elapsed = 0;
      ticksDone = 0;
      panelDone = false;
      mailDone = false;
      const y = Number.isFinite(yaw) ? yaw : Math.PI;
      // Backward is the opposite of the way the player faces: forward is
      // (-sin yaw, -cos yaw) in src/player/Player.js.
      backX = Math.sin(y);
      backZ = Math.cos(y);
      place();
      return true;
    },

    /**
     * One step of the move.
     * @param {number} dt seconds since the last frame
     * @returns {string[]} the beats that landed on this step ('clock', 'panel', 'mail')
     */
    update(dt) {
      if (!started || finished) return [];
      const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
      elapsed = Math.min(seconds, elapsed + step);
      const t = elapsed / seconds;
      const fired = collect(t);
      if (elapsed >= seconds) {
        finished = true;
        place();
        return fired;
      }
      place();
      return fired;
    },

    /**
     * Run the rest of the move out at once: every beat still owed fires now and
     * the offset goes to exactly zero. The way out that keeps the sequence from
     * ever holding the clock or the camera hostage.
     * @returns {string[]} the beats that landed
     */
    skip() {
      if (!started || finished) return [];
      const fired = collect(1);
      elapsed = seconds;
      finished = true;
      place();
      return fired;
    },

    /** Back to not-started, offsets at zero: a fresh move (a new page, a test). */
    reset() {
      started = false;
      finished = false;
      elapsed = 0;
      ticksDone = 0;
      panelDone = false;
      mailDone = false;
      offset.x = 0;
      offset.y = 0;
      offset.z = 0;
      offset.pitch = 0;
      return true;
    },
  };
}
