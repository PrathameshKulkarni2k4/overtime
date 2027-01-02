import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * Q1 (docs/qa/q1-report.md): the regression list in scripts/qa/regressions.mjs
 * must run green. Six checks in R3, R5 and R6 were red on the untouched tree —
 * they asserted the BUG-03 / BUG-04 bug was still present, or matched too
 * broadly — and were rewritten the right way up.
 *
 * This test is the check beside that change: it drives the script the way the
 * brief runs it and reads its verdict. It fails while any item is red.
 */

const SCRIPT = fileURLToPath(new URL('../scripts/qa/regressions.mjs', import.meta.url));

function runRegressions() {
  return spawnSync(process.execPath, [SCRIPT], {
    encoding: 'utf8',
    timeout: 60000,
  });
}

describe('scripts/qa/regressions.mjs (Q1)', () => {
  const run = runRegressions();
  const out = `${run.stdout ?? ''}${run.stderr ?? ''}`;

  it('exits 0 with no failed check', () => {
    expect(out).not.toMatch(/^\s*FAIL\s/m);
    expect(out).toMatch(/^\d+ passed, 0 failed, \d+ noted$/m);
    expect(run.status).toBe(0);
  });

  it('reports all six regression groups', () => {
    for (const group of ['R1', 'R2', 'R3', 'R4', 'R5', 'R6']) {
      expect(out).toMatch(new RegExp(`^${group}\\s`, 'm'));
    }
  });

  it('keeps a noise check in R3 that can still fail: a floor-1 sprint is silent on floor 3', () => {
    expect(out).toMatch(/ok\s+a sprint on floor 1 is NOT heard by the Manager on floor 3/);
    expect(out).toMatch(/ok\s+the same sprint made on floor 3 IS heard there/);
    expect(out).toMatch(/ok\s+loadFloor\(\) moves the noise floor to the new floor and does not clear the field/);
  });

  it('keeps a noise check in R6 that can still fail: the respawn clear takes 12 m to 0 m', () => {
    expect(out).toMatch(/ok\s+NoiseField offers a clear\(\)/);
    expect(out).toMatch(/ok\s+Game\.recoverFromCaught\(\) calls this\.noise\.clear\(\)/);
    expect(out).toMatch(/ok\s+the noise field is cleared by the time the player wakes at the lift/);
    expect(out).toMatch(/level 12 m at catch, 12 m at respawn before the clear, 0 m after it/);
  });

  it('keeps the R5 lift checks: the first press rides, a locked floor is refused by the keycard', () => {
    expect(out).toMatch(/ok\s+only the first of five presses in a row is accepted/);
    expect(out).toMatch(/ok\s+a press on a floor the keycard does not open is refused by the keycard/);
  });
});
