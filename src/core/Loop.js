export function accumulate(acc, delta, fixedStep, maxDelta = 0.1) {
  const clamped = Math.min(delta, maxDelta);
  const next = acc + clamped;
  const steps = Math.floor(next / fixedStep);
  return { steps, acc: next - steps * fixedStep };
}

export class Loop {
  constructor({ update, render, fixedStep = 1 / 60, maxDelta = 0.1 }) {
    this.update = update;
    this.render = render;
    this.fixedStep = fixedStep;
    this.maxDelta = maxDelta;
    this.acc = 0;
    this.last = 0;
    this.running = false;
    this.frame = this.frame.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
  }

  frame(now) {
    if (!this.running) return;
    const delta = (now - this.last) / 1000;
    this.last = now;
    const { steps, acc } = accumulate(this.acc, delta, this.fixedStep, this.maxDelta);
    this.acc = acc;
    for (let i = 0; i < steps; i++) this.update(this.fixedStep);
    this.render(delta);
    requestAnimationFrame(this.frame);
  }
}
