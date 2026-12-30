/**
 * The Model part in the MVC pattern
 *
 * It is the core module which acts as a physics engine.
 * This physics engine calculates the movements of the ball and the players (Pikachus).
 *
 * It was gained by reverse engineering the original game.
 * The address of each function in the original machine code is specified at the comment above each function.
 * ex) FUN_00403dd0 means the original function at the address 00403dd0.
 *
 *
 * ** Some useful infos below **
 *
 *  Ground width: 432 = 0x1B0
 *  Ground height: 304 = 0x130
 *
 *  X position coordinate: [0, 432], right-direction increasing
 *  Y position coordinate: [0, 304], down-direction increasing
 *
 *  Ball radius: 20 = 0x14
 *  Ball diameter: 40 = 0x28
 *
 *  Player half-width: 32 = 0x20
 *  Player half-height: 32 = 0x20
 *  Player width: 64 = 0x40
 *  Player height: 64 = 0x40
 *
 */
'use strict';
import { aimDashFinish, planDashCombo, prepareFlatSet } from './cpu_dash.js';
import {
  PlayerState,
  touchesBall,
  JUMP_SPEED,
  RUN_SPEED,
  PLAYER_HALF_LENGTH,
} from './player_state.js';
import { spikeVelocity } from './smash.js';
import { rand } from './rand.js';
import { REVERSAL_DURATION } from './skills.js';
import { BLAST_TIME, CAST_TIME, FishingCast } from './fishing_cast.js';
import {
  aimCpuReturn,
  chooseCpuSkill,
  cpuFishingAim,
  cpuWantsTimeStop,
  cpuWantsReversal,
  steerFrozenCpu,
} from './cpu_skills.js';

/** @constant @type {number} ground width */
const GROUND_WIDTH = 432;
/** @constant @type {number} ground half-width, it is also the net pillar x coordinate */
export const GROUND_HALF_WIDTH = (GROUND_WIDTH / 2) | 0; // integer division
/** @constant @type {number} player (Pikachu) length: width = height = 64 */
const PLAYER_LENGTH = PLAYER_HALF_LENGTH * 2;
/** @constant @type {number} player's y coordinate when they are touching ground */
const PLAYER_TOUCHING_GROUND_Y_COORD = 244;
/** @constant @type {number} ball's radius */
const BALL_RADIUS = 20;
/** @constant @type {number} ball's y coordinate when it is touching ground */
const BALL_TOUCHING_GROUND_Y_COORD = 252;
// Preserve the original clearance along the shaft. At the top only the
// cap blocks a downward shot. The clearance grows by one pixel per row.
const NET_HALF_WIDTH = 25;
const NET_CAP_HALF_WIDTH = NET_HALF_WIDTH - BALL_RADIUS;
const NET_TOP = 176;

/**
 * It's for to limit the looping number of the infinite loops.
 * This constant is not in the original machine code. (The original machine code does not limit the looping number.)
 *
 * In the original ball x coord range setting (ball x coord in [20, 432]), the infinite loops in
 * {@link calculateExpectedLandingPointXFor} function and {@link expectedLandingPointXWhenPowerHit} function seems to be always terminated soon.
 * But if the ball x coord range is edited, for example, to [20, 432 - 20] for left-right symmetry,
 * it is observed that the infinite loop in {@link expectedLandingPointXWhenPowerHit} does not terminate.
 * So for safety, this infinite loop limit is included for the infinite loops mentioned above.
 * @constant @type {number}
 */
const INFINITE_LOOP_LIMIT = 1000;

/**
 * Class representing a pack of physical objects i.e. players and ball
 * whose physical values are calculated and set by {@link physicsEngine} function
 */
export class PikaPhysics {
  /**
   * Create a physics pack
   * @param {boolean} isPlayer1Computer Is player on the left (player 1) controlled by computer?
   * @param {boolean} isPlayer2Computer Is player on the right (player 2) controlled by computer?
   */
  constructor(isPlayer1Computer, isPlayer2Computer) {
    this.player1 = new Player(false, isPlayer1Computer);
    this.player2 = new Player(true, isPlayer2Computer);
    this.ball = new Ball(false);
    this.reversal = null;
    this.timeStop = null;
    this.fishing = null;
    this.fishingCue = null;
    this.soloSide = null; // 0 or 1 for the occupied half of the test court
    this.practiceMode = false;
    this.skillCooldownMode = 'wins';
  }

  updateSkillMode() {
    for (const { skill } of [this.player1, this.player2]) {
      if (skill.recordWin) {
        skill.freeUse = this.practiceMode || this.soloSide !== null;
        skill.timeBased = this.skillCooldownMode === 'time';
      }
    }
  }

  recordRoundWinner(side) {
    if (this.practiceMode || this.soloSide !== null) return false;
    const winner = side ? this.player2 : this.player1;
    return Boolean(winner.skill.recordWin && winner.skill.recordWin());
  }

  recallBall() {
    if (this.soloSide === null) return;
    this.reversal = null;
    this.fishing = this.fishingCue = null;
    this.ball.initializeForNewRound(this.soloSide === 1);
    this.ball.rotation = this.ball.fineRotation = 0;
    this.ball.sound.powerHit = this.ball.sound.ballTouchesGround = false;
    this.player1.isCollisionWithBallHappened = false;
    this.player2.isCollisionWithBallHappened = false;
  }

  advanceReversal(seconds) {
    const cast = this.reversal;
    cast.elapsed += seconds;
    if (cast.elapsed < REVERSAL_DURATION - 1e-9) return;
    const ball = this.ball;
    ball.xVelocity = -cast.vx;
    ball.yVelocity = -cast.vy;
    ball.previousX = ball.previousPreviousX = ball.x;
    ball.previousY = ball.previousPreviousY = ball.y;
    calculateExpectedLandingPointXFor(ball);
    this.reversal = null;
  }

  tryFreezeSkill(inputs) {
    // If both players press on the same tick, the side with the ball wins.
    const first = this.ball.x < GROUND_HALF_WIDTH ? 0 : 1;
    for (const side of [first, 1 - first]) {
      if (this.soloSide !== null && side !== this.soloSide) continue;
      const player = side === 0 ? this.player1 : this.player2;
      const { skill } = player;
      if (skill.remaining || player.gameEnded || !canControlPlayer(player))
        continue;
      if (skill.startReversal) {
        if (this.fishing && this.fishing.hook) continue;
        const pressed = player.isComputer
          ? cpuWantsReversal(player, this.ball, predictLandingX)
          : inputs[side].skillHit;
        if (pressed) this.reversal = skill.startReversal(this.ball);
        if (this.reversal) return;
        continue;
      }
      if (!skill.startTimeStop) continue;
      const pressed = player.isComputer
        ? !(this.fishing && this.fishing.hook) &&
          cpuWantsTimeStop(player, this.ball, advanceBall)
        : inputs[side].skillHit;
      if (!pressed) continue;
      this.timeStop = player.skill.startTimeStop(side, player);
      if (this.timeStop) return;
    }
  }

  /**
   * run {@link physicsEngine} function with this physics object and user input
   *
   * @param {PikaUserInput[]} userInputArray userInputArray[0]: PikaUserInput object for player 1, userInputArray[1]: PikaUserInput object for player 2
   * @return {boolean} Is ball touching ground?
   */
  runEngineForNextFrame(userInputArray, seconds = 1 / 25, allowSkills = true) {
    if (this.reversal) {
      this.advanceReversal(seconds);
      return false;
    }
    this.updateSkillMode();
    this.ball.powerHitThisFrame = false;
    this.ball.sniperShot = null;
    this.ball.fishingBlast = false;
    this.fishingCue = null;
    this.ball.redLanding = false;
    // The cast tick starts at 5.0s. Release on the first moving tick so the
    // clock, scenery and any suspended dash resume together.
    if (this.timeStop) {
      this.timeStop.remaining -= seconds;
      if (this.timeStop.remaining < 1e-9) this.timeStop = null;
    }
    if (!this.timeStop && allowSkills) this.tryFreezeSkill(userInputArray);
    if (this.reversal) return false;
    if (this.timeStop) {
      // Skip the entire world step. In particular, don't zero the incoming
      // velocity: both an early return and a timeout need that momentum.
      const stop = this.timeStop;
      const player = stop.side === 0 ? this.player1 : this.player2;
      const other = stop.side === 0 ? this.player2 : this.player1;
      const input = userInputArray[stop.side];
      processPlayerMovementAndSetPlayerPosition(
        player,
        input,
        other,
        this.ball,
        false,
        false,
        true
      );
      if (
        !(this.fishing && this.fishing.hook) &&
        resolvePlayerContact(this.ball, player, input)
      ) {
        this.timeStop = null;
      }
      return false;
    }
    if (this.ball.netSpark && ++this.ball.netSpark.age >= 5) {
      this.ball.netSpark = null;
    }
    const isBallTouchingGround = physicsEngine(
      this.player1,
      this.player2,
      this.ball,
      userInputArray,
      this.soloSide,
      Boolean(this.fishing && this.fishing.hook),
      allowSkills
    );
    // Resolve shots after both players have moved and after physical contacts.
    // The suspended side cannot aim or shoot during time stop.
    const first = this.ball.x < GROUND_HALF_WIDTH ? 0 : 1;
    this.updateFishing(
      userInputArray,
      seconds,
      isBallTouchingGround,
      first,
      allowSkills
    );
    for (const side of [first, 1 - first]) {
      const player = side ? this.player2 : this.player1;
      if (!player.skill.updateSniper) continue;
      if (this.ball.fishingBlast || (this.fishing && this.fishing.hook))
        continue;
      if (
        (this.soloSide !== null && this.soloSide !== side) ||
        (isBallTouchingGround && this.soloSide === null) ||
        !allowSkills ||
        player.gameEnded ||
        !canControlPlayer(player)
      ) {
        player.sniper = null;
        continue;
      }
      player.skill.updateSniper(
        player,
        this.ball,
        userInputArray[side],
        seconds
      );
    }
    if (this.ball.sniperShot) calculateExpectedLandingPointXFor(this.ball);
    // Advance the impact once per simulation step, including the hit frame.
    // Redrawing the same frame must not shorten the effect.
    if (this.ball.punchEffectRadius > 0) {
      this.ball.punchEffectRadius -= 2;
    }
    return isBallTouchingGround;
  }

  updateFishing(inputs, seconds, landed, first, allowSkills) {
    const players = [this.player1, this.player2];
    if (landed && this.soloSide === null) {
      this.fishing = null;
      return;
    }
    const cast = this.fishing;
    if (cast) {
      const player = players[cast.side];
      cast.elapsed += seconds;
      if (cast.hook) {
        cast.reel(this.ball);
        if (cast.elapsed >= BLAST_TIME - 1e-9) {
          const aim = player.isComputer
            ? cpuFishingAim(player, players[1 - cast.side])
            : inputs[cast.side].xDirection;
          cast.blast(this.ball, aim);
          calculateExpectedLandingPointXFor(this.ball);
          this.fishingCue = 'fishingBlast';
          this.fishing = null;
        }
      } else if (!canControlPlayer(player) || player.gameEnded) {
        this.fishing = null;
      } else if (cast.elapsed >= CAST_TIME - 1e-9) {
        if (player.skill.hookBall(this.ball, cast, player)) {
          this.fishingCue = 'fishingReel';
        } else {
          this.fishing = null;
        }
      }
      return;
    }
    if (!allowSkills) return;
    for (const side of [first, 1 - first]) {
      const player = players[side];
      if (
        (this.soloSide === null || this.soloSide === side) &&
        inputs[side].skillHit &&
        player.skill.hookBall &&
        !player.skill.remaining &&
        !player.gameEnded &&
        canControlPlayer(player)
      ) {
        this.fishing = new FishingCast(side);
        this.fishingCue = 'fishingCast';
        return;
      }
    }
  }
}

/**
 * Class (or precisely, Interface) representing user input (from keyboard or joystick, whatever)
 */
export class PikaUserInput {
  constructor() {
    /** @type {number} 0: no horizontal-direction input, -1: left-direction input, 1: right-direction input */
    this.xDirection = 0;
    /** @type {number} 0: no vertical-direction input, -1: up-direction input, 1: down-direction input */
    this.yDirection = 0;
    /** @type {number} 0: auto-repeated or no power hit input, 1: not auto-repeated power hit input */
    this.powerHit = 0;
    this.skillHit = 0;
    this.skillHeld = false;
    this.skillDirection = null;
  }
}

/**
 * Class representing a player
 *
 * Player 1 property address: 00411F28 -> +28 -> +10 -> +C -> ...
 * Player 2 property address: 00411F28 -> +28 -> +10 -> +10 -> ...
 * The "..." part is written on the line comment at the right side of each property.
 * e.g. address to player1.isPlayer: 00411F28 -> +28 -> +10 -> +C -> +A0
 * e.g. address to player2.isComputer: 00411F28 -> +28 -> +10 -> +10 -> +A4
 *
 * For initial values: refer to FUN_000403a90 && FUN_00401f40
 */
class Player {
  /**
   * create a player
   * @param {boolean} isPlayer2 Is this player on the right side?
   * @param {boolean} isComputer Is this player controlled by computer?
   */
  constructor(isPlayer2, isComputer) {
    /** @type {boolean} Is this player on the right side? */
    this.isPlayer2 = isPlayer2; // 0xA0
    /** @type {boolean} Is controlled by computer? */
    this.isComputer = isComputer; // 0xA4
    this.character = null;
    this.skillId = 'none';
    /** @type {{remaining?: number, requiredWins?: number, freeUse?: boolean, recordWin?: () => boolean, onPowerHit?: (ball: Ball) => void, onRoundStart?: Function, startDash?: Function, startTimeStop?: Function, startReversal?: Function, updateSniper?: Function}} */
    this.skill = {};
    const origin = isPlayer2 ? GROUND_HALF_WIDTH : 0;
    this.bounds = {
      left: origin + PLAYER_HALF_LENGTH,
      right: origin + GROUND_HALF_WIDTH - PLAYER_HALF_LENGTH,
      top: PLAYER_HALF_LENGTH,
      bottom: PLAYER_TOUCHING_GROUND_Y_COORD,
    };
    this.initializeForNewRound();

    /** @type {number} -1: left, 0: no diving, 1: right */
    this.divingDirection = 0; // 0xB4
    /** @type {number} */
    this.lyingDownDurationLeft = -1; // 0xB8
    /** @type {boolean} */
    this.isWinner = false; // 0xD0
    /** @type {boolean} */
    this.gameEnded = false; // 0xD4

    /**
     * It flips randomly to 0 or 1 by the {@link letComputerDecideUserInput} function (FUN_00402360)
     * when ball is hanging around on the other player's side.
     * If it is 0, computer player stands by around the middle point of their side.
     * If it is 1, computer player stands by adjacent to the net.
     * @type {number} 0 or 1
     */
    this.computerWhereToStandBy = 0; // 0xDC

    /**
     * This property is not in the player pointers of the original source code.
     * But for sound effect (especially for stereo sound),
     * it is convenient way to give sound property to a Player.
     * The original name is stereo sound.
     * @type {Object.<string, boolean>}
     */
    this.sound = {
      pipikachu: false,
      dash: false,
      sniperDraw: false,
      sniperAim: false,
      chu: false,
    };
  }

  /**
   * initialize for new round
   */
  initializeForNewRound() {
    /** @type {number} x coord */
    this.x = 36; // 0xA8 // initialized to 36 (player1) or 396 (player2)
    if (this.isPlayer2) {
      this.x = GROUND_WIDTH - 36;
    }
    /** @type {number} y coord */
    this.y = PLAYER_TOUCHING_GROUND_Y_COORD; // 0xAC   // initialized to 244
    /** @type {number} y direction velocity */
    this.yVelocity = 0; // 0xB0  // initialized to 0
    /** @type {boolean} */
    this.isCollisionWithBallHappened = false; // 0xBC   // initialized to 0 i.e false
    this.skillSwing = false;
    /** @type {{elapsed: number, angle: number|null, beep: number, distance?: number}|null} */
    this.sniper = null;
    /** @type {import('./skills.js').DashMotion | null} */
    this.dash = null;
    this.dashCombo = null;

    /** @type {PlayerState} */
    this.state = PlayerState.NORMAL; // 0xC0   // initialized to 0
    /** @type {number} */
    this.frameNumber = 0; // 0xC4   // initialized to 0
    /** @type {number} */
    this.normalStatusArmSwingDirection = 1; // 0xC8  // initialized to 1
    /** @type {number} */
    this.delayBeforeNextFrame = 0; // 0xCC  // initialized to 0

    /**
     * This value is initialized to (_rand() % 5) before the start of every round.
     * The greater the number, the bolder the computer player.
     *
     * If computer has higher boldness,
     * judges more the ball is hanging around the other player's side,
     * has greater distance to the expected landing point of the ball,
     * jumps more,
     * and dives less.
     * See the source code of the {@link letComputerDecideUserInput} function (FUN_00402360).
     *
     * @type {number} 0, 1, 2, 3 or 4
     */
    this.computerBoldness = rand() % 5; // 0xD8  // initialized to (_rand() % 5)
  }
}

/**
 * Class representing a ball
 *
 * Ball property address: 00411F28 -> +28 -> +10 -> +14 -> ...
 * The "..." part is written on the line comment at the right side of each property.
 * e.g. address to ball.fineRotation: 00411F28 -> +28 -> +10 -> +14 -> +48
 *
 * For initial Values: refer to FUN_000403a90 && FUN_00402d60
 */
class Ball {
  /**
   * Create a ball
   * @param {boolean} isPlayer2Serve Will player 2 serve on this new round?
   */
  constructor(isPlayer2Serve) {
    this.initializeForNewRound(isPlayer2Serve);
    /** @type {number} x coord of expected landing point */
    this.expectedLandingPointX = 0; // 0x40
    /**
     * ball rotation frame number selector
     * During the period where it continues to be 5, hyper ball glitch occur.
     * @type {number} 0, 1, 2, 3, 4 or 5
     * */
    this.rotation = 0; // 0x44
    /** @type {number} */
    this.fineRotation = 0; // 0x48
    /** @type {number} x coord for punch effect */
    this.punchEffectX = 0; // 0x50
    /** @type {number} y coord for punch effect */
    this.punchEffectY = 0; // 0x54

    /**
     * this property is not in the ball pointer of the original source code.
     * But for sound effect (especially for stereo sound),
     * it is convenient way to give sound property to a Ball.
     * The original name is stereo sound.
     */
    this.sound = {
      powerHit: false,
      ballTouchesGround: false,
    };
  }

  /**
   * Initialize for new round
   * @param {boolean} isPlayer2Serve will player on the right side serve on this new round?
   */
  initializeForNewRound(isPlayer2Serve) {
    /** @type {number} x coord */
    this.x = 56; // 0x30    // initialized to 56 or 376
    if (isPlayer2Serve === true) {
      this.x = GROUND_WIDTH - 56;
    }
    /** @type {number} y coord */
    this.y = 0; // 0x34   // initialized to 0
    // A recalled ball starts a fresh trail at the serve point.
    this.previousX = this.previousPreviousX = this.x;
    this.previousY = this.previousPreviousY = this.y;
    /** @type {number} x direction velocity */
    this.xVelocity = 0; // 0x38  // initialized to 0
    /** @type {number} y direction velocity */
    this.yVelocity = 1; // 0x3C  // initialized to 1
    /** @type {number} punch effect radius */
    this.punchEffectRadius = 0; // 0x4c // initialized to 0
    this.netSpark = null;
    /** @type {boolean} is power hit */
    this.isPowerHit = false; // 0x68  // initialized to 0 i.e. false
    // A contact is a single event, even when returning an existing power shot.
    this.powerHitThisFrame = false;
    this.sniperShot = null;
    this.sniperFlight = false;
    this.fishingBlast = false;
    this.redLanding = false;
    this.redTrail = false;
  }
}

/**
 * FUN_00403dd0
 * This is the Pikachu Volleyball physics engine!
 * This physics engine calculates and set the physics values for the next frame.
 *
 * @param {Player} player1 player on the left side
 * @param {Player} player2 player on the right side
 * @param {Ball} ball ball
 * @param {PikaUserInput[]} userInputArray userInputArray[0]: user input for player 1, userInputArray[1]: user input for player 2
 * @param {number|null} soloSide Only this side participates on a test court.
 * @return {boolean} Is ball touching ground?
 */
function physicsEngine(
  player1,
  player2,
  ball,
  userInputArray,
  soloSide,
  tethered,
  allowSkills
) {
  const isBallTouchingGround =
    !tethered && processCollisionBetweenBallAndWorldAndSetBallPosition(ball);
  const endedPlay = isBallTouchingGround && soloSide === null;

  let player;
  let theOtherPlayer;
  for (let i = 0; i < 2; i++) {
    if (soloSide !== null && i !== soloSide) continue;
    if (i === 0) {
      player = player1;
      theOtherPlayer = player2;
    } else {
      player = player2;
      theOtherPlayer = player1;
    }

    // FUN_00402d90 omitted
    // FUN_00402810 omitted
    // this javascript code is refactored not to need above two function except for
    // a part of FUN_00402d90:
    // FUN_00402d90 include FUN_004031b0(calculateExpectedLandingPointXFor)
    if (!tethered) calculateExpectedLandingPointXFor(ball);

    processPlayerMovementAndSetPlayerPosition(
      player,
      userInputArray[i],
      theOtherPlayer,
      ball,
      endedPlay,
      allowSkills && !tethered
    );
    if (endedPlay || player.state !== PlayerState.POWER_HIT) {
      player.skillSwing = false;
    }

    // FUN_00402830 omitted
    // FUN_00406020 omitted
    // These two functions omitted above maybe participate in graphic drawing for a player
  }

  if (tethered) return false;
  for (let i = 0; i < 2; i++) {
    if (soloSide !== null && i !== soloSide) continue;
    if (i === 0) {
      player = player1;
    } else {
      player = player2;
    }

    // FUN_00402810 omitted: this javascript code is refactored not to need this function

    const hit = resolvePlayerContact(ball, player, userInputArray[i]);
    if (
      hit &&
      player.isComputer &&
      player.skill.startDash &&
      !player.dash &&
      allowSkills &&
      !endedPlay &&
      !player.skill.remaining &&
      canControlPlayer(player)
    ) {
      player.dashCombo = planDashCombo(
        player,
        ball,
        i === 0 ? player2 : player1,
        advanceBall
      );
    }
  }

  // FUN_00403040
  // FUN_00406020
  // These two functions omitted above maybe participate in graphic drawing for a player

  return isBallTouchingGround;
}

// Only a new contact returns the ball and releases time stop.
function resolvePlayerContact(ball, player, input) {
  const touching = touchesBall(ball, player);
  const hit = touching && !player.isCollisionWithBallHappened;
  player.isCollisionWithBallHappened = touching;
  if (hit) processCollisionBetweenBallAndPlayer(ball, player, input);
  return hit;
}

function canControlPlayer(player) {
  return (
    player.state === PlayerState.NORMAL ||
    player.state === PlayerState.JUMPING ||
    player.state === PlayerState.POWER_HIT
  );
}

/**
 * FUN_00402dc0
 * Process collision between ball and world and set ball position
 * @param {Ball} ball
 * @return {boolean} Is ball touching ground?
 */
function processCollisionBetweenBallAndWorldAndSetBallPosition(ball) {
  // This is not part of this function in the original assembly code.
  // In the original assembly code, it is processed in other function (FUN_00402ee0)
  // But it is proper to process here.
  ball.previousPreviousX = ball.previousX;
  ball.previousPreviousY = ball.previousY;
  ball.previousX = ball.x;
  ball.previousY = ball.y;

  // "(ball.xVelocity / 2) | 0" is integer division by 2
  let futureFineRotation = ball.fineRotation + ((ball.xVelocity / 2) | 0);
  // If futureFineRotation === 50, it skips next if statement finely.
  // Then ball.fineRotation = 50, and then ball.rotation = 5 (which designates hyper ball sprite!).
  // In this way, hyper ball glitch occur!
  // If this happen at the end of round,
  // since ball.xVelocity is 0-initialized at each start of round,
  // hyper ball sprite is rendered continuously until a collision happens.
  if (futureFineRotation < 0) {
    futureFineRotation += 50;
  } else if (futureFineRotation > 50) {
    futureFineRotation += -50;
  }
  ball.fineRotation = futureFineRotation;
  ball.rotation = (ball.fineRotation / 10) | 0; // integer division

  if (advanceBall(ball, true)) {
    // FUN_00408470 omitted
    // the function omitted above receives 100 * (ball.x - 216),
    // i.e. horizontal displacement from net maybe for stereo sound?
    // code function (ballpointer + 0x28 + 0x10)? omitted
    // the omitted two functions maybe do a part of sound playback role.
    ball.sound.ballTouchesGround = true;
    ball.redLanding = ball.redTrail;
    if (ball.redTrail || ball.sniperFlight) ball.isPowerHit = false;
    ball.sniperFlight = false;
    ball.redTrail = false;

    ball.yVelocity = -ball.yVelocity;
    ball.punchEffectX = ball.x;
    ball.y = BALL_TOUCHING_GROUND_Y_COORD;
    ball.punchEffectRadius = BALL_RADIUS;
    ball.punchEffectY = BALL_TOUCHING_GROUND_Y_COORD + BALL_RADIUS;
    return true;
  }

  return false;
}

/**
 * FUN_00401fc0
 * Process player movement according to user input and set player position
 * @param {Player} player
 * @param {PikaUserInput} userInput
 * @param {Player} theOtherPlayer
 * @param {Ball} ball
 * @param {boolean} landed Whether the ball already hit the ground this step
 */
function processPlayerMovementAndSetPlayerPosition(
  player,
  userInput,
  theOtherPlayer,
  ball,
  landed,
  allowCpuSkills = false,
  frozenBall = false
) {
  if (player.isComputer === true) {
    letComputerDecideUserInput(player, ball, theOtherPlayer, userInput);
    if (frozenBall) steerFrozenCpu(player, ball, userInput);
    else if (allowCpuSkills && !landed) {
      chooseCpuSkill(
        player,
        ball,
        theOtherPlayer,
        userInput,
        predictLandingX,
        advanceBall
      );
    }
  }

  // if player is lying down.. don't move
  if (player.state === PlayerState.LYING_DOWN) {
    player.lyingDownDurationLeft += -1;
    if (player.lyingDownDurationLeft < -1) {
      player.state = PlayerState.NORMAL;
    }
    return;
  }

  const canMove = canControlPlayer(player);
  if (player.dash && (player.dash.done || player.gameEnded)) player.dash = null;
  if (
    canMove &&
    !landed &&
    !player.gameEnded &&
    !player.dash &&
    userInput.skillHit &&
    player.skill.startDash
  ) {
    player.dash = player.skill.startDash(
      player,
      userInput.skillDirection || userInput
    );
    if (player.dash) player.sound.dash = true;
  }
  if (player.dash) {
    // Only a horizontal dash started on the ground can also take a jump.
    if (player.dash.startedOnGround && !player.dash.dy)
      moveVertically(player, userInput, canMove);
    player.dash.advance(player);
    if (player.dash.dy !== 0) player.yVelocity = 0;
    if (player.y === player.bounds.bottom) {
      player.state = PlayerState.NORMAL;
      player.frameNumber = 0;
      player.yVelocity = 0;
    } else if (player.state === PlayerState.NORMAL) {
      player.state = PlayerState.JUMPING;
      player.frameNumber = 0;
    }
  } else {
    moveHorizontally(player, userInput, canMove);
    moveVertically(player, userInput, canMove);
  }

  if (
    player.isComputer &&
    (frozenBall || (player.skill.startDash && allowCpuSkills && !landed)) &&
    (player.state === PlayerState.JUMPING ||
      player.state === PlayerState.POWER_HIT) &&
    !player.isCollisionWithBallHappened &&
    touchesBall(ball, player)
  ) {
    if (frozenBall || player.dash) {
      if (
        frozenBall ||
        !aimDashFinish(player, ball, theOtherPlayer, userInput, advanceBall)
      )
        aimCpuReturn(player, ball, theOtherPlayer, userInput, predictLandingX);
    } else if (!player.skill.remaining) {
      prepareFlatSet(player, ball, theOtherPlayer, userInput, advanceBall);
    }
  }
  updatePlayerAction(player, userInput);
}

function moveHorizontally(player, userInput, canMove) {
  let playerVelocityX = 0;
  if (canMove) {
    playerVelocityX = userInput.xDirection * RUN_SPEED;
  } else if (player.state === PlayerState.DIVING) {
    playerVelocityX = player.divingDirection * 8;
  }

  const { left, right } = player.bounds;
  player.x = Math.max(left, Math.min(right, player.x + playerVelocityX));
}

function moveVertically(player, userInput, canMove) {
  // jump
  if (
    canMove &&
    (userInput.yDirection === -1 || (player.dash && userInput.jumpPressed)) &&
    player.y === PLAYER_TOUCHING_GROUND_Y_COORD // player is touching on the ground
  ) {
    player.yVelocity = JUMP_SPEED;
    player.state = PlayerState.JUMPING;
    player.frameNumber = 0;
    // maybe-stereo-sound function FUN_00408470 (0x90) omitted:
    // refer to a detailed comment above about this function
    // maybe-sound code function (playerpointer + 0x90 + 0x10)? omitted
    player.sound.chu = true;
  }

  // gravity
  const futurePlayerY = player.y + player.yVelocity;
  player.y = futurePlayerY;
  if (futurePlayerY < PLAYER_TOUCHING_GROUND_Y_COORD) {
    player.yVelocity += 1;
  } else if (futurePlayerY > PLAYER_TOUCHING_GROUND_Y_COORD) {
    // if player is landing..
    player.yVelocity = 0;
    player.y = PLAYER_TOUCHING_GROUND_Y_COORD;
    player.frameNumber = 0;
    if (player.state === PlayerState.DIVING) {
      // if player is diving..
      player.state = PlayerState.LYING_DOWN;
      player.frameNumber = 0;
      player.lyingDownDurationLeft = 3;
    } else {
      player.state = PlayerState.NORMAL;
    }
  }
}

function updatePlayerAction(player, userInput) {
  const skillHit =
    userInput.skillHit === 1 &&
    player.state === PlayerState.JUMPING &&
    typeof player.skill.onPowerHit === 'function' &&
    player.skill.remaining === 0;
  if (userInput.powerHit === 1 || skillHit) {
    if (player.state === PlayerState.JUMPING) {
      // Keep the choice for the entire swing, even after the key is released.
      player.skillSwing = skillHit;
      // if player is jumping..
      // then player do power hit!
      player.delayBeforeNextFrame = 5;
      player.frameNumber = 0;
      player.state = PlayerState.POWER_HIT;
      // maybe-sound function (playerpointer + 0x90 + 0x18)? omitted
      // Leave the swing silent. The ball triggers the impact sound on contact.
    } else if (
      player.state === PlayerState.NORMAL &&
      !player.dash &&
      userInput.xDirection !== 0
    ) {
      // then player do diving!
      player.state = PlayerState.DIVING;
      player.frameNumber = 0;
      player.divingDirection = userInput.xDirection;
      player.yVelocity = -5;
      // maybe-stereo-sound function FUN_00408470 (0x90) omitted:
      // refer to a detailed comment above about this function
      // maybe-sound code function (playerpointer + 0x90 + 0x10)? omitted
      player.sound.chu = true;
    }
  }

  if (player.state === PlayerState.JUMPING) {
    player.frameNumber = (player.frameNumber + 1) % 3;
  } else if (player.state === PlayerState.POWER_HIT) {
    if (player.delayBeforeNextFrame < 1) {
      player.frameNumber += 1;
      if (player.frameNumber > 4) {
        player.frameNumber = 0;
        player.state = PlayerState.JUMPING;
      }
    } else {
      player.delayBeforeNextFrame -= 1;
    }
  } else if (player.state === PlayerState.NORMAL) {
    player.delayBeforeNextFrame += 1;
    if (player.delayBeforeNextFrame > 3) {
      player.delayBeforeNextFrame = 0;
      const futureFrameNumber =
        player.frameNumber + player.normalStatusArmSwingDirection;
      if (futureFrameNumber < 0 || futureFrameNumber > 4) {
        player.normalStatusArmSwingDirection =
          -player.normalStatusArmSwingDirection;
      }
      player.frameNumber =
        player.frameNumber + player.normalStatusArmSwingDirection;
    }
  }

  if (player.gameEnded === true) {
    if (player.state === PlayerState.NORMAL) {
      if (player.isWinner === true) {
        player.state = PlayerState.WON;
        // maybe-stereo-sound function FUN_00408470 (0x90) omitted:
        // refer to a detailed comment above about this function
        // maybe-sound code function (0x98 + 0x10) omitted
        player.sound.pipikachu = true;
      } else {
        player.state = PlayerState.LOST;
      }
      player.delayBeforeNextFrame = 0;
      player.frameNumber = 0;
    }
    processGameEndFrameFor(player);
  }
}

/**
 * FUN_004025e0
 * Process game end frame (for winner and loser motions) for the given player
 * @param {Player} player
 */
function processGameEndFrameFor(player) {
  if (player.gameEnded === true && player.frameNumber < 4) {
    player.delayBeforeNextFrame += 1;
    if (player.delayBeforeNextFrame > 4) {
      player.delayBeforeNextFrame = 0;
      player.frameNumber += 1;
    }
  }
}

/**
 * FUN_004030a0
 * Process collision between ball and player.
 * This function only sets velocity of ball and expected landing point x of ball.
 * This function does not set position of ball.
 * The ball position is set by {@link processCollisionBetweenBallAndWorldAndSetBallPosition} function
 *
 * @param {Ball} ball
 * @param {Player} player
 * @param {PikaUserInput} userInput
 */
function processCollisionBetweenBallAndPlayer(ball, player, userInput) {
  const playerX = player.x;
  ball.redTrail = false;
  ball.sniperFlight = false;
  // playerX is pika's x position
  // if collision occur,
  // greater the x position difference between pika and ball,
  // greater the x velocity of the ball.
  if (ball.x < playerX) {
    // Since javascript division is float division by default,
    // Here we use "| 0" to do integer division (refer to: https://stackoverflow.com/a/17218003/8581025)
    ball.xVelocity = -((Math.abs(ball.x - playerX) / 3) | 0);
  } else if (ball.x > playerX) {
    ball.xVelocity = (Math.abs(ball.x - playerX) / 3) | 0;
  }

  // If ball velocity x is 0, randomly choose one of -1, 0, 1.
  if (ball.xVelocity === 0) {
    ball.xVelocity = (rand() % 3) - 1;
  }

  const ballAbsYVelocity = Math.abs(ball.yVelocity);
  ball.yVelocity = -ballAbsYVelocity;

  if (ballAbsYVelocity < 15) {
    ball.yVelocity = -15;
  }

  // player is jumping and power hitting
  if (player.state === PlayerState.POWER_HIT) {
    const velocity = spikeVelocity(
      player,
      ball,
      userInput.xDirection,
      userInput.yDirection
    );
    ball.xVelocity = velocity.x;
    ball.yVelocity = velocity.y;
    ball.punchEffectX = ball.x;
    ball.punchEffectY = ball.y;

    if (player.skillSwing && player.skill.remaining === 0) {
      player.skill.onPowerHit(ball);
      player.skillSwing = false;
    }
    ball.punchEffectRadius = BALL_RADIUS;
    // maybe-stereo-sound function FUN_00408470 (0x90) omitted:
    // refer to a detailed comment above about this function
    // maybe-soundcode function (ballpointer + 0x24 + 0x10) omitted:
    ball.sound.powerHit = true;
    ball.powerHitThisFrame = true;
    ball.isPowerHit = true;
  } else {
    ball.isPowerHit = false;
  }

  calculateExpectedLandingPointXFor(ball);
}

// Shared by the live court and landing predictions. Test the moving centre
// against the net bounds (already expanded for the radius of the ball).
// Reflect only the distance remaining after the first contact.
function advanceBall(ball, live = false) {
  const { x, y } = ball;
  let vx = ball.xVelocity,
    vy = ball.yVelocity;
  if (x + vx < BALL_RADIUS || x + vx > GROUND_WIDTH) vx = -vx;
  if (y + vy < 0) vy = 1;

  let nextX = x + vx;
  let nextY = y + vy;
  // Mirror the near side about the centre line. In these coordinates the
  // net occupies u <= 25, v >= 0 and u <= 5 + v. Sweep all three faces so
  // even a shot crossing the entire cap in one tick hits the correct one.
  const v = y - NET_TOP;
  // A steep ball may already be on the far side as it reaches net height.
  const atTop = v < 0 && vy > 0 ? x - (vx * v) / vy : x;
  const side = atTop < GROUND_HALF_WIDTH ? -1 : 1;
  const u = (x - GROUND_HALF_WIDTH) * side;
  const du = vx * side;
  const gap = u - NET_CAP_HALF_WIDTH - v;
  const faceTime = du < 0 ? (NET_HALF_WIDTH - u) / du : -1;
  const faceY = y + vy * faceTime;
  if (v > 0 && u < NET_HALF_WIDTH && gap < 0) {
    // Recover a ball already inside the net without crossing the centre.
    vx = side * Math.abs(vx);
    if (v < BALL_RADIUS) vy = -Math.abs(vy);
    nextX = x + vx;
    nextY = y + vy;
  } else if (
    vy > 0 &&
    v <= 0 &&
    v + vy >= 0 &&
    Math.abs(atTop - GROUND_HALF_WIDTH) <= NET_CAP_HALF_WIDTH
  ) {
    if (live) ball.netSpark = { x: atTop, y: NET_TOP, side: 0, age: 0 };
    nextY = 2 * NET_TOP - nextY;
    vy = -vy;
  } else if (
    faceTime >= 0 &&
    faceTime <= 1 &&
    faceY >= NET_TOP + BALL_RADIUS &&
    faceY <= BALL_TOUCHING_GROUND_Y_COORD
  ) {
    if (live) {
      ball.netSpark = {
        x: GROUND_HALF_WIDTH + side * NET_CAP_HALF_WIDTH,
        y: faceY,
        side,
        age: 0,
      };
    }
    nextX = 2 * (GROUND_HALF_WIDTH + side * NET_HALF_WIDTH) - nextX;
    vx = -vx;
  } else if (gap >= 0 && vy > du && gap <= vy - du) {
    const contactY = v + (vy * gap) / (vy - du);
    if (contactY >= 0 && contactY <= BALL_RADIUS) {
      if (live) {
        ball.netSpark = {
          x: GROUND_HALF_WIDTH + side * NET_CAP_HALF_WIDTH,
          y: NET_TOP,
          side,
          age: 0,
        };
      }
      // Reflect the remaining displacement across the sloped shoulder.
      const penetration = vy - du - gap;
      nextX += side * penetration;
      nextY -= penetration;
      vx = side * vy;
      vy = du;
    }
  }
  ball.xVelocity = vx;
  ball.yVelocity = vy;
  if (nextY > BALL_TOUCHING_GROUND_Y_COORD) return true;
  ball.x = nextX;
  ball.y = nextY;
  ball.yVelocity++;
  return false;
}

/**
 * FUN_004031b0
 * Calculate x coordinate of expected landing point of the ball
 * @param {Ball} ball
 */
function calculateExpectedLandingPointXFor(ball) {
  ball.expectedLandingPointX = predictLandingX(
    ball.x,
    ball.y,
    ball.xVelocity,
    ball.yVelocity
  );
}

function predictLandingX(x, y, xVelocity, yVelocity) {
  const copyBall = { x, y, xVelocity, yVelocity };
  let loopCounter = 0;
  while (true) {
    loopCounter++;

    if (advanceBall(copyBall) || loopCounter >= INFINITE_LOOP_LIMIT) break;
  }
  return copyBall.x;
}

/**
 * FUN_00402360
 * Computer controls its player by this function.
 * Computer decides the user input for the player it controls,
 * according to the game situation it figures out
 * by the given parameters (player, ball and theOtherPlayer),
 * and reflects these to the given user input object.
 *
 * @param {Player} player The player whom computer controls
 * @param {Ball} ball ball
 * @param {Player} theOtherPlayer The other player
 * @param {PikaUserInput} userInput user input of the player whom computer controls
 */
function letComputerDecideUserInput(player, ball, theOtherPlayer, userInput) {
  userInput.skillHit = 0;
  userInput.skillHeld = false;
  userInput.skillDirection = null;
  userInput.xDirection = 0;
  userInput.yDirection = 0;
  userInput.powerHit = 0;

  let virtualExpectedLandingPointX = ball.expectedLandingPointX;
  if (
    Math.abs(ball.x - player.x) > 100 &&
    Math.abs(ball.xVelocity) < player.computerBoldness + 5
  ) {
    const leftBoundary = Number(player.isPlayer2) * GROUND_HALF_WIDTH;
    if (
      (ball.expectedLandingPointX <= leftBoundary ||
        ball.expectedLandingPointX >=
          Number(player.isPlayer2) * GROUND_WIDTH + GROUND_HALF_WIDTH) &&
      player.computerWhereToStandBy === 0
    ) {
      // If conditions above met, the computer estimates the proper location to stay as the middle point of their side
      virtualExpectedLandingPointX =
        leftBoundary + ((GROUND_HALF_WIDTH / 2) | 0);
    }
  }

  if (
    Math.abs(virtualExpectedLandingPointX - player.x) >
    player.computerBoldness + 8
  ) {
    if (player.x < virtualExpectedLandingPointX) {
      userInput.xDirection = 1;
    } else {
      userInput.xDirection = -1;
    }
  } else if (rand() % 20 === 0) {
    player.computerWhereToStandBy = rand() % 2;
  }

  if (player.state === PlayerState.NORMAL) {
    if (
      Math.abs(ball.xVelocity) < player.computerBoldness + 3 &&
      Math.abs(ball.x - player.x) < PLAYER_HALF_LENGTH &&
      ball.y > -36 &&
      ball.y < 10 * player.computerBoldness + 84 &&
      ball.yVelocity > 0
    ) {
      userInput.yDirection = -1;
    }

    const leftBoundary = Number(player.isPlayer2) * GROUND_HALF_WIDTH;
    const rightBoundary = (Number(player.isPlayer2) + 1) * GROUND_HALF_WIDTH;
    if (
      ball.expectedLandingPointX > leftBoundary &&
      ball.expectedLandingPointX < rightBoundary &&
      Math.abs(ball.x - player.x) >
        player.computerBoldness * 5 + PLAYER_LENGTH &&
      ball.x > leftBoundary &&
      ball.x < rightBoundary &&
      ball.y > 174
    ) {
      // If conditions above met, the computer decides to dive!
      userInput.powerHit = 1;
      if (player.x < ball.x) {
        userInput.xDirection = 1;
      } else {
        userInput.xDirection = -1;
      }
    }
  } else if (
    player.state === PlayerState.JUMPING ||
    player.state === PlayerState.POWER_HIT
  ) {
    if (Math.abs(ball.x - player.x) > 8) {
      if (player.x < ball.x) {
        userInput.xDirection = 1;
      } else {
        userInput.xDirection = -1;
      }
    }
    if (Math.abs(ball.x - player.x) < 48 && Math.abs(ball.y - player.y) < 48) {
      const willInputPowerHit = decideWhetherInputPowerHit(
        player,
        ball,
        theOtherPlayer,
        userInput
      );
      if (willInputPowerHit === true) {
        userInput.powerHit = 1;
        if (
          Math.abs(theOtherPlayer.x - player.x) < 80 &&
          userInput.yDirection !== -1
        ) {
          userInput.yDirection = -1;
        }
      }
    }
  }
}

/**
 * FUN_00402630
 * This function is called by {@link letComputerDecideUserInput},
 * and also sets x and y direction user input so that it participate in
 * the decision of the direction of power hit.
 * @param {Player} player the player whom computer controls
 * @param {Ball} ball ball
 * @param {Player} theOtherPlayer The other player
 * @param {PikaUserInput} userInput user input for the player whom computer controls
 * @return {boolean} Will input power hit?
 */
function decideWhetherInputPowerHit(player, ball, theOtherPlayer, userInput) {
  if (rand() % 2 === 0) {
    for (let xDirection = 1; xDirection > -1; xDirection--) {
      for (let yDirection = -1; yDirection < 2; yDirection++) {
        const expectedLandingPointX = expectedLandingPointXWhenPowerHit(
          player,
          xDirection,
          yDirection,
          ball
        );
        if (
          (expectedLandingPointX <=
            Number(player.isPlayer2) * GROUND_HALF_WIDTH ||
            expectedLandingPointX >=
              Number(player.isPlayer2) * GROUND_WIDTH + GROUND_HALF_WIDTH) &&
          Math.abs(expectedLandingPointX - theOtherPlayer.x) > PLAYER_LENGTH
        ) {
          userInput.xDirection = xDirection;
          userInput.yDirection = yDirection;
          return true;
        }
      }
    }
  } else {
    for (let xDirection = 1; xDirection > -1; xDirection--) {
      for (let yDirection = 1; yDirection > -2; yDirection--) {
        const expectedLandingPointX = expectedLandingPointXWhenPowerHit(
          player,
          xDirection,
          yDirection,
          ball
        );
        if (
          (expectedLandingPointX <=
            Number(player.isPlayer2) * GROUND_HALF_WIDTH ||
            expectedLandingPointX >=
              Number(player.isPlayer2) * GROUND_WIDTH + GROUND_HALF_WIDTH) &&
          Math.abs(expectedLandingPointX - theOtherPlayer.x) > PLAYER_LENGTH
        ) {
          userInput.xDirection = xDirection;
          userInput.yDirection = yDirection;
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * FUN_00402870
 * This function is called by {@link decideWhetherInputPowerHit},
 * and calculates the expected x coordinate of the landing point of the ball
 * when power hit
 * @param {Player} player
 * @param {number} horizontal
 * @param {number} vertical
 * @param {Ball} ball
 * @return {number} predicted landing point
 */
function expectedLandingPointXWhenPowerHit(player, horizontal, vertical, ball) {
  const velocity = spikeVelocity(player, ball, horizontal, vertical);
  return predictLandingX(ball.x, ball.y, velocity.x, velocity.y);
}
