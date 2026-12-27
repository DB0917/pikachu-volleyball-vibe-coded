/**
 * This module takes charge of the user input via keyboard
 */
'use strict';
import { PikaUserInput } from './physics.js';

/**
 * Class representing a keyboard used to control a player
 */
export class PikaKeyboard extends PikaUserInput {
  /**
   * Create a keyboard used for game controller
   * left, right, up, down, powerHit: KeyboardEvent.code value for each
   * Refer {@link https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code/code_values}
   * @param {string} left KeyboardEvent.code value of the key to use for left
   * @param {string} right KeyboardEvent.code value of the key to use for right
   * @param {string} up KeyboardEvent.code value of the key to use for up
   * @param {string} down KeyboardEvent.code value of the key to use for down
   * @param {string} powerHit KeyboardEvent.code value of the key to use for power hit or selection
   * @param {string} downRight KeyboardEvent.code value of the key to use for having the same effect
   *                           when pressing down key and right key at the same time (Only player 1
   *                           has this key)
   * @param {string[]} skillCodes Alternate keys for the same skill
   */
  constructor(
    left,
    right,
    up,
    down,
    powerHit,
    downRight = null,
    skillCodes = []
  ) {
    super();

    /** @type {boolean} */
    this.powerHitKeyIsDownPrevious = false;
    this.bufferedAction = null;

    /** @type {Key} */
    this.leftKey = new Key(left);
    /** @type {Key} */
    this.rightKey = new Key(right);
    /** @type {Key} */
    this.upKey = new Key(up, () => {
      this.pendingJump = true;
    });
    this.pendingJump = false;
    /** @type {Key} */
    this.downKey = new Key(down);
    /** @type {Key} */
    this.powerHitKey = new Key(powerHit);
    /** @type {Key} */
    this.downRightKey = new Key(downRight);
    this.pendingSkill = null;
    this.skillKeys = skillCodes.map(
      (code) =>
        new Key(code, () => {
          // A tap can begin and end between simulation ticks. Remember the
          // direction at key-down without changing the live movement input.
          this.pendingSkill = this.readDirection();
          // Let a downward dash override a jump key that is still held.
          if (this.downKey.isDown || this.downRightKey.isDown) {
            this.pendingSkill.yDirection = 1;
          }
        })
    );
  }

  clearSkillPress() {
    this.pendingSkill = null;
  }

  readDirection() {
    const right = this.rightKey.isDown || this.downRightKey.isDown;
    const down = this.downKey.isDown || this.downRightKey.isDown;
    return {
      xDirection: this.leftKey.isDown ? -1 : Number(right),
      yDirection: this.upKey.isDown ? -1 : Number(down),
    };
  }

  selectionInput() {
    // 1P uses F as a dedicated reel key here, and down-right in matches.
    if (!this.downRightKey.value) return this;
    return {
      xDirection: this.leftKey.isDown ? -1 : Number(this.rightKey.isDown),
      yDirection: this.upKey.isDown ? -1 : Number(this.downRightKey.isDown),
      powerHit: this.powerHit,
    };
  }

  /** Freeze input for one simulation tick. */
  getInput(holding = false) {
    const direction = this.readDirection();
    // Preserve a short jump tap without changing the direction used to aim.
    this.jumpPressed = this.pendingJump;
    if (!holding) this.pendingJump = false;
    this.xDirection = direction.xDirection;
    this.yDirection = direction.yDirection;
    const isDown = this.powerHitKey.isDown;
    if (!this.powerHitKeyIsDownPrevious && isDown) {
      this.powerHit = 1;
    } else {
      this.powerHit = 0;
    }
    this.powerHitKeyIsDownPrevious = isDown;
    this.skillDirection = this.pendingSkill;
    this.skillHit = this.skillDirection ? 1 : 0;
    // The press can be buffered, but aim always follows the live key state.
    this.skillHeld = this.skillKeys.some((key) => key.isDown);
    this.clearSkillPress();

    // Keep a short tap during hit-stop, including the direction of a dive.
    // A later attack takes priority over a jump. Never repeat a held attack.
    const attack = this.powerHit || this.skillHit;
    if (holding) {
      if (attack || (!this.bufferedAction && this.yDirection === -1)) {
        this.bufferedAction = {
          xDirection: this.xDirection,
          yDirection: this.yDirection,
          powerHit: this.powerHit,
          skillHit: this.skillHit,
          skillDirection: this.skillDirection,
        };
      }
    } else if (this.bufferedAction) {
      const bufferedAttack =
        this.bufferedAction.powerHit || this.bufferedAction.skillHit;
      if (!attack && bufferedAttack) {
        Object.assign(this, this.bufferedAction);
      } else if (!bufferedAttack && this.yDirection === 0) {
        this.yDirection = -1;
      }
      this.bufferedAction = null;
    }
  }

  /**
   * Subscribe keydown, keyup event listeners for the keys of this keyboard
   */
  subscribe() {
    this.leftKey.subscribe();
    this.rightKey.subscribe();
    this.upKey.subscribe();
    this.downKey.subscribe();
    this.powerHitKey.subscribe();
    this.downRightKey.subscribe();
    for (const key of this.skillKeys) key.subscribe();
  }

  /**
   * Unsubscribe keydown, keyup event listeners for the keys of this keyboard
   */
  unsubscribe() {
    this.leftKey.unsubscribe();
    this.rightKey.unsubscribe();
    this.upKey.unsubscribe();
    this.downKey.unsubscribe();
    this.powerHitKey.unsubscribe();
    this.downRightKey.unsubscribe();
    for (const key of this.skillKeys) key.unsubscribe();
    this.pendingJump = false;
    this.clearSkillPress();
  }
}

/**
 * Class representing a key on a keyboard
 * referred to: https://github.com/kittykatattack/learningPixi
 */
class Key {
  /**
   * Create a key
   * Refer {@link https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code/code_values}
   * @param {string} value KeyboardEvent.code value of this key
   * @param {() => void} [onPress] Called once per distinct key press
   */
  constructor(value, onPress = null) {
    this.value = value;
    this.onPress = onPress;
    this.isDown = false;
    this.isUp = true;

    this.downListener = this.downHandler.bind(this);
    this.upListener = this.upHandler.bind(this);
    this.subscribe();
  }

  /**
   * When key downed
   * @param {KeyboardEvent} event
   */
  downHandler(event) {
    if (event.code === this.value) {
      if (!this.isDown && !event.repeat && this.onPress) this.onPress();
      this.isDown = true;
      this.isUp = false;
      event.preventDefault();
    }
  }

  /**
   * When key upped
   * @param {KeyboardEvent} event
   */
  upHandler(event) {
    if (event.code === this.value) {
      this.isDown = false;
      this.isUp = true;
      event.preventDefault();
    }
  }

  /**
   * Subscribe event listeners
   */
  subscribe() {
    // I think an event listener for keyup should be attached
    // before the one for keydown to prevent a buggy behavior.
    // If keydown event listener were attached first and
    // a key was downed and upped before keyup event listener were attached,
    // I think the value of this.isDown would be true (and the value of this.isUp would be false)
    // for a while before the user press this key again.
    window.addEventListener('keyup', this.upListener);
    window.addEventListener('keydown', this.downListener);
  }

  /**
   * Unsubscribe event listeners
   */
  unsubscribe() {
    window.removeEventListener('keydown', this.downListener);
    window.removeEventListener('keyup', this.upListener);
    this.isDown = false;
    this.isUp = true;
  }
}
