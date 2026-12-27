// Count completed renders against real time, including long frames that Pixi
// caps for physics. A hidden tab starts a new sample when it becomes visible.
export class FpsCounter {
  constructor(element) {
    this.element = element;
    this.setEnabled(false);
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    this.element.hidden = !enabled;
    this.reset();
  }

  reset() {
    this.start = null;
    this.frames = 0;
    this.element.textContent = '-- FPS';
  }

  record(now) {
    if (this.start === null) {
      this.start = now;
      return;
    }
    this.frames++;
    const elapsed = now - this.start;
    if (elapsed < 500) return;
    const fps = Math.round((1000 * this.frames) / elapsed);
    this.element.textContent = `${fps} FPS`;
    this.start = now;
    this.frames = 0;
  }
}
