import { CONFIG } from '../config.js';

export class Clock {
  constructor({ startMinutes, endMinutes, minutesPerSecond } = CONFIG.clock) {
    this.startMinutes = startMinutes;
    this.endMinutes = endMinutes;
    this.minutesPerSecond = minutesPerSecond;
    this.minutes = startMinutes;
  }

  tick(dt) {
    this.minutes = Math.min(this.endMinutes, this.minutes + dt * this.minutesPerSecond);
  }

  /**
   * Jump the clock forward by game minutes (filing a task, being caught).
   * @param {number} minutes
   */
  advance(minutes) {
    this.minutes = Math.min(this.endMinutes, this.minutes + minutes);
  }

  get progress() {
    return (this.minutes - this.startMinutes) / (this.endMinutes - this.startMinutes);
  }

  get done() {
    return this.minutes >= this.endMinutes;
  }

  get label() {
    const total = this.minutes % 1440;
    const h24 = Math.floor(total / 60);
    const m = Math.floor(total % 60);
    const suffix = h24 >= 12 ? 'pm' : 'am';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
  }
}
