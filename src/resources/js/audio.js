/**
 * This module takes charge of the game audio (or sounds)
 */
'use strict';
import { sound, Sound, filters } from '@pixi/sound';
import { ASSETS_PATH } from './assets_path.js';
import { TimeStopAudio } from './time_stop_audio.js';
import { ReversalAudio } from './reversal_audio.js';

const SOUNDS = ASSETS_PATH.SOUNDS;

/** @typedef {import('@pixi/loaders').LoaderResource} LoaderResource */

/**
 * Class representing audio
 */
export class PikaAudio {
  /**
   * Create a PikaAudio object
   * @param {Object.<string,LoaderResource>} resources loader.resources
   */
  constructor(resources) {
    // Music and the clock are global. Only positional effects need panning.
    this.sounds = {
      bgm: resources[SOUNDS.BGM].sound,
      pipikachu: new PikaStereoSound(resources[SOUNDS.PIPIKACHU].sound),
      dash: new PikaStereoSound(resources[SOUNDS.DASH].sound),
      // Use the decoded shot directly so the first shot never waits for a clone.
      sniper: resources[SOUNDS.SNIPER].sound,
      sniperDraw: new PikaStereoSound(resources[SOUNDS.SNIPER_DRAW].sound),
      fishingCast: resources[SOUNDS.FISHING_CAST].sound,
      fishingReel: resources[SOUNDS.FISHING_REEL].sound,
      fishingFuse: resources[SOUNDS.FISHING_FUSE].sound,
      fishingBlast: resources[SOUNDS.FISHING_BLAST].sound,
      sniperAim: resources[SOUNDS.SNIPER_AIM].sound,
      fire: new PikaStereoSound(resources[SOUNDS.FIRE].sound),
      fireLanding: new PikaStereoSound(resources[SOUNDS.FIRE_LANDING].sound),
      ready: new PikaStereoSound(resources[SOUNDS.READY].sound),
      stopTime: resources[SOUNDS.STOP_TIME].sound,
      tick: resources[SOUNDS.TIME_TICK].sound,
      tock: resources[SOUNDS.TIME_TOCK].sound,
      resumeTime: resources[SOUNDS.RESUME_TIME].sound,
      reversalPull: resources[SOUNDS.REVERSAL_PULL].sound,
      reversalTurn: resources[SOUNDS.REVERSAL_TURN].sound,
      reversalLock: resources[SOUNDS.REVERSAL_LOCK].sound,
      reversalLaunch: resources[SOUNDS.REVERSAL_LAUNCH].sound,
      chu: new PikaStereoSound(resources[SOUNDS.CHU].sound),
      pi: new PikaStereoSound(resources[SOUNDS.PI].sound),
      pikachu: new PikaStereoSound(resources[SOUNDS.PIKACHU].sound),
      powerHit: new PikaStereoSound(resources[SOUNDS.POWERHIT].sound),
      ballTouchesGround: new PikaStereoSound(
        resources[SOUNDS.BALLTOUCHESGROUND].sound
      ),
    };

    this.sounds.bgm.loop = true;
    this.timeStop = new TimeStopAudio(this.sounds);
    /** @constant @type {number} proper bgm volume */
    this.properBGMVolume = 0.2;
    /** @constant @type {number} proper sfx volume */
    this.properSFXVolume = 0.35;
    this.adjustVolume();
    this.reversal = new ReversalAudio(this.sounds);
  }

  /**
   * Adjust audio volume
   */
  adjustVolume() {
    for (const prop in this.sounds) {
      if (prop === 'bgm') {
        this.sounds[prop].volume = this.properBGMVolume;
      } else {
        this.sounds[prop].volume = this.properSFXVolume;
      }
    }
  }

  /**
   * turn BGM volume
   * @param {boolean} turnOn turnOn? turnOff
   */
  turnBGMVolume(turnOn) {
    // The player's preference is independent of the current skill fade.
    this.sounds.bgm.muted = !turnOn;
  }

  /**
   * turn SFX volume
   * @param {boolean} turnOn turnOn? turnOff
   */
  turnSFXVolume(turnOn) {
    let volume;
    if (turnOn) {
      volume = this.properSFXVolume;
    } else {
      volume = 0;
    }
    for (const prop in this.sounds) {
      if (prop !== 'bgm') {
        this.sounds[prop].volume = volume;
      }
    }
  }

  muteAll() {
    sound.muteAll();
  }

  unmuteAll() {
    sound.unmuteAll();
  }
}

/**
 * Class representing a stereo sound
 */
class PikaStereoSound {
  /**
   * create a PikaStereoSound object
   * @param {Sound} sound
   */
  constructor(sound) {
    this.center = sound;
    this.left = Sound.from(sound.url);
    this.right = Sound.from(sound.url);

    const centerPanning = new filters.StereoFilter(0);
    const leftPanning = new filters.StereoFilter(-0.75);
    const rightPanning = new filters.StereoFilter(0.75);
    this.center.filters = [centerPanning];
    this.left.filters = [leftPanning];
    this.right.filters = [rightPanning];
  }

  /**
   * @param {number} v volume: number in [0, 1]
   */
  set volume(v) {
    this.center.volume = v;
    this.left.volume = v;
    this.right.volume = v;
  }

  /**
   * @param {boolean} bool
   */
  set loop(bool) {
    this.center.loop = bool;
    this.left.loop = bool;
    this.right.loop = bool;
  }

  /**
   * play this stereo sound
   * @param {number} leftOrCenterOrRight -1: left, 0: center, 1: right
   */
  play(leftOrCenterOrRight = 0) {
    if (leftOrCenterOrRight === 0) {
      this.center.play();
    } else if (leftOrCenterOrRight === -1) {
      this.left.play();
    } else if (leftOrCenterOrRight === 1) {
      this.right.play();
    }
  }

  /**
   * stop this stereo sound
   */
  stop() {
    this.center.stop();
    this.left.stop();
    this.right.stop();
  }
}
