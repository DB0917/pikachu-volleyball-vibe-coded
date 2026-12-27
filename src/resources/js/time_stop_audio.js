// Use simulation time so pauses, speed changes and early hits never leave
// a scheduled tick behind. The same stop object lasts for one cast.
export class TimeStopAudio {
  constructor(sounds) {
    this.sounds = sounds;
    this.active = null;
    this.beat = 0;
  }

  update(stop) {
    const sounds = this.sounds;
    if (stop !== this.active) {
      if (stop) {
        if (!this.active) sounds.bgm.pause();
        // Cut off any lingering court sounds, including the previous cast.
        for (const key in sounds) {
          if (key !== 'bgm') sounds[key].stop();
        }
        sounds.stopTime.play();
        this.beat = 0;
      } else {
        this.stopClock();
        sounds.bgm.resume();
        sounds.resumeTime.play();
      }
      this.active = stop;
    }
    if (!stop) return;
    const beat = Math.floor((stop.duration - stop.remaining) * 2 + 1e-8);
    if (beat > this.beat) {
      this.beat = beat;
      (beat % 2 ? sounds.tick : sounds.tock).play();
    }
  }

  stopClock() {
    this.sounds.stopTime.stop();
    this.sounds.tick.stop();
    this.sounds.tock.stop();
  }

  reset() {
    this.stopClock();
    this.sounds.resumeTime.stop();
    if (this.active) {
      // Pixi's WebAudioInstance.stop needs a live source to detach it.
      this.sounds.bgm.resume();
      this.sounds.bgm.stop();
      this.active = null;
    }
  }
}
