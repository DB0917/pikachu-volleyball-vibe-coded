const FADE_OUT = 0.16;
const FADE_IN = 0.4;

// The visual frame drives the ratchet and impact. Only a completed
// reversal in the physics engine can play the launch.
export class ReversalAudio {
  constructor(sounds) {
    this.sounds = sounds;
    this.effects = [
      sounds.reversalPull,
      sounds.reversalTurn,
      sounds.reversalLock,
      sounds.reversalLaunch,
    ];
    this.active = false;
    this.musicVolume = sounds.bgm.volume;
    this.musicLevel = 1;
    this.holdMusic = false;
    this.pausedDuringFade = false;
  }

  start() {
    this.stopEffects();
    this.holdMusic = true;
    this.active = true;
    this.turns = 0;
    this.locked = false;
    this.sounds.reversalPull.play();
  }

  update({ turns, locked }) {
    if (!this.active || this.locked) return;
    // After a dropped frame play only the most recent visible cue.
    if (locked) {
      this.locked = true;
      this.sounds.reversalLock.play();
    } else if (turns > this.turns) {
      this.turns = turns;
      this.sounds.reversalTurn.play({ speed: 0.88 + 0.09 * (turns - 1) });
    }
  }

  release() {
    if (!this.active) return;
    this.active = false;
    this.sounds.reversalLaunch.play();
  }

  // The release tick only flips velocity. Wait for play to actually
  // resume so another freeze can take over without a burst of music.
  resumeMusic() {
    if (!this.holdMusic || this.active) return;
    this.holdMusic = false;
    if (this.sounds.bgm.paused) this.sounds.bgm.resume();
  }

  advanceMusic(seconds) {
    const target = this.holdMusic ? 0 : 1;
    if (this.musicLevel === target) return;
    const delta = this.holdMusic ? -seconds / FADE_OUT : seconds / FADE_IN;
    const level = Math.min(1, Math.max(0, this.musicLevel + delta));
    this.musicLevel = level;
    const bgm = this.sounds.bgm;
    bgm.volume = this.musicVolume * (level * level * (3 - 2 * level));
    if (level === 0 && !bgm.paused) bgm.pause();
  }

  setPaused(paused) {
    const bgm = this.sounds.bgm;
    if (paused && (this.holdMusic || this.musicLevel < 1) && bgm.isPlaying) {
      this.pausedDuringFade = true;
      bgm.pause();
    } else if (!paused && this.pausedDuringFade) {
      this.pausedDuringFade = false;
      bgm.resume();
    }
    for (const sound of this.effects) {
      if (paused && sound.isPlaying) sound.pause();
      else if (!paused && sound.paused) sound.resume();
    }
  }

  stopEffects() {
    this.active = false;
    // Pixi must reattach paused WebAudio sources before stop can remove them.
    this.setPaused(false);
    for (const sound of this.effects) sound.stop();
  }

  reset(restarting = false) {
    this.stopEffects();
    if (restarting && (this.holdMusic || this.musicLevel < 1)) {
      const bgm = this.sounds.bgm;
      if (bgm.paused) bgm.resume();
      bgm.stop();
      bgm.volume = this.musicVolume;
      this.musicLevel = 1;
      this.holdMusic = false;
    } else {
      this.resumeMusic();
    }
  }
}
