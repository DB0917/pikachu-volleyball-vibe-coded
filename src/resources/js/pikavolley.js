/**
 * The Controller part in MVC pattern
 */
'use strict';
import { GROUND_HALF_WIDTH, PikaPhysics } from './physics.js';
import { MenuView, GameView, FadeInOut, IntroView } from './view.js';
import { PikaKeyboard } from './keyboard.js';
import { PikaAudio } from './audio.js';
import { PlayerSelection } from './selection.js';
import { MatchStats } from './match_stats.js';
import { SKILL_KEYS, SNIPER_AIM_TIME } from './skills.js';
import { SelectionView } from './selection_view.js';
import { SmashImpact } from './smash.js';
import { RoundSlowMotion } from './frame_clock.js';

/** @typedef {import('@pixi/display').Container} Container */
/** @typedef {import('@pixi/loaders').LoaderResource} LoaderResource */

/** @typedef GameState @type {function():void} */

/**
 * Class representing Pikachu Volleyball game
 */
export class PikachuVolleyball {
  /**
   * Create a Pikachu Volleyball game which includes physics, view, audio
   * @param {Container} stage container which is rendered by PIXI.Renderer or PIXI.CanvasRenderer
   * @param {Object.<string,LoaderResource>} resources resources property of the PIXI.Loader object which is used for loading the game resources
   */
  constructor(stage, resources) {
    this.view = {
      intro: new IntroView(resources),
      menu: new MenuView(resources),
      selection: new SelectionView(resources),
      game: new GameView(resources),
      fadeInOut: new FadeInOut(resources),
    };
    stage.addChild(this.view.intro.container);
    stage.addChild(this.view.menu.container);
    stage.addChild(this.view.selection.sprite);
    stage.addChild(this.view.game.container);
    stage.addChild(this.view.fadeInOut.black);
    this.view.intro.visible = false;
    this.view.menu.visible = false;
    this.view.game.visible = false;
    this.view.fadeInOut.visible = false;

    this.audio = new PikaAudio(resources);
    this.physics = new PikaPhysics(true, true);
    this.smash = new SmashImpact();
    this.players = [this.physics.player1, this.physics.player2];
    this.choices = [];
    this.matchStats = null;
    this.keyboardArray = [
      new PikaKeyboard(
        'KeyD',
        'KeyG',
        'KeyR',
        'KeyV',
        'KeyZ',
        'KeyF',
        SKILL_KEYS[0].codes
      ),
      new PikaKeyboard( // for player2
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Enter',
        null,
        SKILL_KEYS[1].codes
      ),
    ];

    /** @type {number} simulation steps per second at the selected speed */
    this.normalFPS = 25;
    this.slowMotion = new RoundSlowMotion();

    /** @type {number} 0: with computer, 1: with friend */
    this.selectedWithWho = 0;

    /** @type {number[]} [0] for player 1 score, [1] for player 2 score */
    this.scores = [0, 0];
    /** @type {number} winning score: if either one of the players reaches this score, game ends */
    this.winningScore = 15;

    /** @type {boolean} Is the game ended? */
    this.gameEnded = false;
    /** @type {boolean} Is the round ended? */
    this.roundEnded = false;
    /** @type {boolean} Will player 2 serve? */
    this.isPlayer2Serve = false;

    /** @type {number} frame counter */
    this.frameCounter = 0;
    /** @type {Object.<string,number>} total number of frames for each game state */
    this.frameTotal = {
      intro: 165,
      afterMenuSelection: 15,
      beforeStartOfNewGame: 15,
      startOfNewGame: 71,
      afterEndOfRound: 5,
      beforeStartOfNextRound: 30,
      gameEnd: 211,
    };

    /** @type {number} counter for frames while there is no input from keyboard */
    this.noInputFrameCounter = 0;
    /** @type {Object.<string,number>} total number of frames to be rendered while there is no input */
    this.noInputFrameTotal = {
      menu: 225,
    };

    /** @type {boolean} true: paused, false: not paused */
    this.paused = false;

    /** @type {boolean} true: stereo, false: mono */
    this.isStereoSound = true;

    /** @type {boolean} true: practice mode on, false: practice mode off */
    this._isPracticeMode = false;

    /**
     * The game state which is being rendered now
     * @type {GameState}
     */
    this.state = this.intro;
  }

  /** @param {number} fraction Progress through the current simulation step. */
  drawFrame(fraction) {
    if (this.state === this.selectPlayers) {
      this.view.selection.draw(
        this.choices,
        this.frameCounter + fraction,
        this.physics.soloSide
      );
      return;
    }
    if (this.state === this.menu && this.view.menu.visible) {
      this.view.menu.drawTilePosition(fraction);
    }
    const game = this.view.game;
    if (!game.visible) return;
    if (this.physics.reversal) {
      game.motion.draw(1);
      game.ballMotion.draw(1);
      game.scenery.draw(1);
      return;
    }
    const freeze =
      this.smash.flashing ||
      this.state === this.afterEndOfRound ||
      (this.state === this.beforeStartOfNextRound && this.frameCounter === 0);
    const motionFraction = freeze ? 1 : this.slowMotion.fraction(fraction);
    game.motion.draw(motionFraction);
    const stop = this.physics.timeStop;
    const worldFraction = stop ? 1 : motionFraction;
    game.ballMotion.draw(worldFraction);
    game.drawNetSpark(this.physics.ball.netSpark, worldFraction);
    game.scenery.draw(worldFraction);
    game.skills.draw(
      this.players,
      game,
      worldFraction,
      stop,
      fraction / this.normalFPS,
      this.smash.flashing,
      this.physics.fishing
    );
    game.drawSmash(this.smash, fraction);
  }

  /** Advance one complete simulation step. */
  gameLoop() {
    if (this.paused === true) {
      return;
    }
    // Consume input edges during the cut-in without queuing a second cast.
    if (this.physics.reversal) {
      for (const keyboard of this.keyboardArray) keyboard.getInput();
      this.physics.advanceReversal(1 / this.normalFPS);
      if (!this.physics.reversal) {
        this.audio.reversal.release();
        this.view.game.drawPlayersAndBall(this.physics, true);
        this.view.game.scenery.capture(true);
      }
      return;
    }
    if (this.view.game.visible && !this.gameEnded) {
      const stop = this.physics.timeStop;
      for (let side = 0; side < this.players.length; side++) {
        if (stop && stop.side !== side) continue;
        const { skill } = this.players[side];
        if (skill.tick && skill.tick(1 / this.normalFPS) && !stop) {
          this.audio.sounds.ready.play(
            this.isStereoSound ? (side ? 1 : -1) : 0
          );
        }
      }
    }
    if (this.smash.holding) {
      for (const keyboard of this.keyboardArray) keyboard.getInput(true);
      this.smash.advance();
      return;
    }
    if (this.slowMotion.active && !this.slowMotion.advance()) {
      if (!this.slowMotion.active) {
        // Fade only after the final slow step has been displayed in full.
        this.view.fadeInOut.changeBlackAlphaBy(1 / 16);
        this.state = this.afterEndOfRound;
      }
      return;
    }
    // catch keyboard input and freeze it
    this.keyboardArray[0].getInput();
    this.keyboardArray[1].getInput();
    this.state();
  }

  /**
   * Intro: a man with a brief case
   * @type {GameState}
   */
  intro() {
    if (this.frameCounter === 0) {
      this.view.intro.visible = true;
      this.view.fadeInOut.setBlackAlphaTo(0);
      this.audio.sounds.bgm.stop();
    }
    this.view.intro.drawMark(this.frameCounter);
    this.frameCounter++;

    if (
      this.keyboardArray[0].powerHit === 1 ||
      this.keyboardArray[1].powerHit === 1
    ) {
      this.frameCounter = 0;
      this.view.intro.visible = false;
      this.state = this.menu;
    }

    if (this.frameCounter >= this.frameTotal.intro) {
      this.frameCounter = 0;
      this.view.intro.visible = false;
      this.state = this.menu;
    }
  }

  /**
   * Select a computer match, two-player match or solo test court.
   * @type {GameState}
   */
  menu() {
    if (this.frameCounter === 0) {
      this.view.menu.visible = true;
      this.view.fadeInOut.setBlackAlphaTo(0);
      this.selectedWithWho = 0;
      this.lastMenuDirection = 0;
      this.view.menu.selectWithWho(this.selectedWithWho);
    }
    this.view.menu.drawFightMessage(this.frameCounter);
    this.view.menu.drawSachisoft(this.frameCounter);
    this.view.menu.drawSittingPikachuTiles(this.frameCounter);
    this.view.menu.drawPikachuVolleyballMessage(this.frameCounter);
    this.view.menu.drawPokemonMessage(this.frameCounter);
    this.view.menu.drawWithWhoMessages(this.frameCounter);
    this.frameCounter++;

    if (
      this.frameCounter < 71 &&
      (this.keyboardArray[0].powerHit === 1 ||
        this.keyboardArray[1].powerHit === 1)
    ) {
      this.frameCounter = 71;
      return;
    }

    if (this.frameCounter <= 71) {
      return;
    }

    const direction =
      this.keyboardArray[0].yDirection || this.keyboardArray[1].yDirection;
    const next = this.selectedWithWho + direction;
    if (
      direction &&
      direction !== this.lastMenuDirection &&
      next >= 0 &&
      next <= 2
    ) {
      this.noInputFrameCounter = 0;
      this.selectedWithWho = next;
      this.view.menu.selectWithWho(this.selectedWithWho);
      this.audio.sounds.pi.play();
    } else {
      this.noInputFrameCounter++;
    }
    this.lastMenuDirection = direction;

    if (
      this.keyboardArray[0].powerHit === 1 ||
      this.keyboardArray[1].powerHit === 1
    ) {
      const side = this.keyboardArray[0].powerHit ? 0 : 1;
      this.physics.soloSide = this.selectedWithWho === 2 ? side : null;
      this.players.forEach((player, i) => {
        player.isComputer = this.selectedWithWho !== 1 && i !== side;
      });
      this.audio.sounds.pi.play();
      this.choices = this.players.map((p) => new PlayerSelection(p.isComputer));
      if (this.selectedWithWho === 0) {
        this.choices[1 - side].enableCpuSkillSelection();
      }
      if (this.profiles) this.profiles.restore(this.choices);
      // Temporarily cover the menu without resetting its animated messages.
      this.view.menu.container.visible = false;
      this.view.selection.sprite.visible = true;
      this.frameCounter = 0;
      this.noInputFrameCounter = 0;
      this.state = this.selectPlayers;
      return;
    }

    if (this.noInputFrameCounter >= this.noInputFrameTotal.menu) {
      this.physics.soloSide = null;
      this.physics.player1.isComputer = true;
      this.physics.player2.isComputer = true;
      this.choices = this.players.map(() => new PlayerSelection(true));
      this.frameCounter = 0;
      this.noInputFrameCounter = 0;
      this.state = this.afterMenuSelection;
    }
  }

  selectPlayers() {
    this.frameCounter++;
    const cpu = this.choices.find((choice) => choice.editableCpu);
    if (cpu) {
      const human = this.choices.findIndex((choice) => !choice.cpu);
      const input = this.keyboardArray[human].selectionInput();
      const choice = this.choices[human].ready ? cpu : this.choices[human];
      if (choice.update(input)) this.audio.sounds.pi.play();
      if (choice !== cpu) cpu.lastY = input.yDirection;
    } else {
      for (let i = 0; i < 2; i++) {
        if (!this.choices[i].update(this.keyboardArray[i].selectionInput()))
          continue;
        this.audio.sounds.pi.play();
      }
    }
    if (this.choices.every((choice) => choice.ready)) {
      if (this.saveSelections) this.saveSelections(this.choices);
      if (
        this.scoringEnabled &&
        this.choices.some((choice) => choice.profile)
      ) {
        this.matchStats = new MatchStats(
          this.choices,
          this.physics.skillCooldownMode
        );
      }
      this.view.selection.draw(
        this.choices,
        this.frameCounter,
        this.physics.soloSide
      );
      this.audio.sounds.pikachu.play();
      this.frameCounter = 0;
      this.state = this.afterMenuSelection;
    }
  }

  cancelSelection() {
    if (this.state !== this.selectPlayers || this.paused) return;
    this.physics.soloSide = null;
    this.view.selection.sprite.visible = false;
    this.view.menu.visible = true;
    this.frameCounter = 71;
    this.state = this.menu;
    this.audio.sounds.pi.play();
  }

  /**
   * Fade out after menu selection
   * @type {GameState}
   */
  afterMenuSelection() {
    this.view.fadeInOut.changeBlackAlphaBy(1 / 16);
    this.frameCounter++;
    if (this.frameCounter >= this.frameTotal.afterMenuSelection) {
      this.frameCounter = 0;
      this.state = this.beforeStartOfNewGame;
    }
  }

  /**
   * Delay before start of new game (This is for the delay that exist in the original game)
   * @type {GameState}
   */
  beforeStartOfNewGame() {
    this.frameCounter++;
    if (this.frameCounter >= this.frameTotal.beforeStartOfNewGame) {
      this.frameCounter = 0;
      this.view.menu.visible = false;
      this.view.selection.sprite.visible = false;
      this.choices.forEach((choice, i) => choice.apply(this.players[i]));
      this.physics.updateSkillMode();
      this.state = this.startOfNewGame;
    }
  }

  /**
   * Start of new game: Initialize ball and players and print game start message
   * @type {GameState}
   */
  startOfNewGame() {
    if (this.frameCounter === 0) {
      this.view.game.visible = true;
      this.gameEnded = false;
      this.roundEnded = false;
      this.isPlayer2Serve = this.physics.soloSide === 1;
      this.view.game.setCourt(this.physics.soloSide, this.scoringEnabled);
      this.smash.reset();
      this.physics.player1.gameEnded = false;
      this.physics.player1.isWinner = false;
      this.physics.player2.gameEnded = false;
      this.physics.player2.isWinner = false;

      this.scores[0] = 0;
      this.scores[1] = 0;
      this.view.game.drawScoresToScoreBoards(this.scores);

      this.prepareServe();

      this.view.fadeInOut.setBlackAlphaTo(1); // set black screen
      this.audio.sounds.bgm.play();
    }

    this.view.game.drawGameStartMessage(
      this.frameCounter,
      this.frameTotal.startOfNewGame
    );
    this.view.game.drawCloudsAndWave();
    this.view.fadeInOut.changeBlackAlphaBy(-(1 / 17)); // fade in
    this.frameCounter++;

    if (this.frameCounter >= this.frameTotal.startOfNewGame) {
      this.frameCounter = 0;
      this.view.fadeInOut.setBlackAlphaTo(0);
      this.state = this.round;
    }
  }

  prepareServe() {
    this.physics.timeStop = null;
    this.physics.fishing = null;
    for (const player of this.players) player.initializeForNewRound();
    this.physics.ball.initializeForNewRound(this.isPlayer2Serve);
    for (const player of this.players) {
      if (player.skill.onRoundStart) {
        player.skill.onRoundStart(player, this.physics);
      }
    }
    this.view.game.drawPlayersAndBall(this.physics, true);
  }

  recallBall() {
    if (
      this.paused ||
      this.state !== this.round ||
      this.physics.soloSide === null
    ) {
      return;
    }
    this.smash.reset();
    this.physics.recallBall();
    this.audio.reversal.reset();
    this.audio.sounds.fishingFuse.stop();
    this.view.game.drawBall(this.physics.ball, true);
  }

  /** @type {GameState} */
  round() {
    const pressedPowerHit =
      this.keyboardArray[0].powerHit === 1 ||
      this.keyboardArray[1].powerHit === 1;

    if (
      this.physics.player1.isComputer === true &&
      this.physics.player2.isComputer === true &&
      pressedPowerHit
    ) {
      this.restart();
      return;
    }

    if (this.roundEnded) {
      for (const input of this.keyboardArray) input.skillHit = 0;
    }
    const previousCast = this.physics.fishing;
    const isBallTouchingGround = this.physics.runEngineForNextFrame(
      this.keyboardArray,
      1 / this.normalFPS,
      !this.roundEnded && !this.gameEnded
    );
    if (this.physics.reversal) {
      this.audio.reversal.start();
      this.smash.reset();
      this.view.game.drawSmash(this.smash, 0);
      return;
    }
    const stop = this.physics.timeStop;
    this.audio.timeStop.update(stop);
    if (!stop) this.audio.reversal.resumeMusic();
    if (previousCast && !this.physics.fishing)
      this.audio.sounds.fishingFuse.stop();
    const cue = this.physics.fishingCue;
    if (!stop && cue) {
      this.audio.sounds[cue].play();
      if (cue === 'fishingReel') this.audio.sounds.fishingFuse.play();
    }

    this.playSoundEffect();
    this.view.game.drawPlayersAndBall(this.physics);
    if (!stop) this.view.game.drawCloudsAndWave();

    if (
      stop ||
      this.gameEnded ||
      this.roundEnded ||
      (isBallTouchingGround && !this.physics.ball.sniperShot)
    ) {
      this.smash.reset();
    } else if (this.physics.ball.powerHitThisFrame) {
      this.smash.start(this.physics.ball);
      if (this.smash.sniper) this.audio.sounds.sniper.play();
    } else {
      this.smash.advance();
    }

    if (this.gameEnded === true) {
      this.view.game.drawGameEndMessage(this.frameCounter);
      this.frameCounter++;
      if (
        this.frameCounter >= this.frameTotal.gameEnd ||
        (this.frameCounter >= 70 && pressedPowerHit)
      ) {
        this.frameCounter = 0;
        this.view.game.visible = false;
        this.state = this.intro;
      }
      return;
    }

    if (isBallTouchingGround && this.scoringEnabled && !this.roundEnded) {
      this.awardPoint(this.physics.ball.x);
    }
  }

  /**
   * The player opposite the landing side scores and serves next.
   * @param {number} landingX Ball center at ground contact
   */
  awardPoint(landingX) {
    this.isPlayer2Serve = landingX < GROUND_HALF_WIDTH;
    const scorer = this.isPlayer2Serve ? 1 : 0;
    this.scores[scorer]++;
    if (this.matchStats) this.matchStats.recordPoint(this.players, scorer);
    const unlocked = this.physics.recordRoundWinner(scorer);
    if (unlocked && this.scores[scorer] < this.winningScore) {
      this.audio.sounds.ready.play(this.isStereoSound ? (scorer ? 1 : -1) : 0);
    }
    this.roundEnded = true;
    if (this.scores[scorer] >= this.winningScore) {
      this.gameEnded = true;
      this.physics.player1.isWinner = scorer === 0;
      this.physics.player2.isWinner = scorer === 1;
      this.physics.player1.gameEnded = true;
      this.physics.player2.gameEnded = true;
      if (this.matchStats) {
        const match = this.matchStats;
        this.matchStats = null;
        this.saveMatch(match, this.scores, this.winningScore);
      }
    } else {
      this.slowMotion.start(this.normalFPS);
    }
    this.view.game.drawScoresToScoreBoards(this.scores);
  }

  /**
   * Fade out after end of round
   * @type {GameState}
   */
  afterEndOfRound() {
    this.view.fadeInOut.changeBlackAlphaBy(1 / 16);
    this.frameCounter++;
    if (this.frameCounter >= this.frameTotal.afterEndOfRound) {
      this.frameCounter = 0;
      this.state = this.beforeStartOfNextRound;
    }
  }

  /**
   * Before start of next round, initialize ball and players, and print ready message
   * @type {GameState}
   */
  beforeStartOfNextRound() {
    if (this.frameCounter === 0) {
      this.view.fadeInOut.setBlackAlphaTo(1);
      this.view.game.drawReadyMessage(false);

      this.prepareServe();
    }

    this.view.game.drawCloudsAndWave();
    this.view.fadeInOut.changeBlackAlphaBy(-(1 / 16));

    this.frameCounter++;
    if (this.frameCounter % 5 === 0) {
      this.view.game.toggleReadyMessage();
    }

    if (this.frameCounter >= this.frameTotal.beforeStartOfNextRound) {
      this.frameCounter = 0;
      this.view.game.drawReadyMessage(false);
      this.view.fadeInOut.setBlackAlphaTo(0);
      this.roundEnded = false;
      this.state = this.round;
    }
  }

  /**
   * Play sound effect on {@link round}
   */
  playSoundEffect() {
    const audio = this.audio;
    // Consume silent events immediately so they don't play on release.
    const play = (effect, pan) => {
      if (!this.physics.timeStop) effect.play(pan);
    };
    for (let i = 0; i < 2; i++) {
      const player = this.physics[`player${i + 1}`];
      const sound = player.sound;
      let leftOrCenterOrRight = 0;
      if (this.isStereoSound) {
        leftOrCenterOrRight = i === 0 ? -1 : 1;
      }
      if (sound.pipikachu === true) {
        play(audio.sounds.pipikachu, leftOrCenterOrRight);
        sound.pipikachu = false;
      }
      if (sound.dash) {
        play(audio.sounds.dash, leftOrCenterOrRight);
        sound.dash = false;
      }
      if (sound.sniperDraw) {
        play(audio.sounds.sniperDraw, leftOrCenterOrRight);
        sound.sniperDraw = false;
      }
      if (sound.sniperAim) {
        if (!this.physics.timeStop) {
          audio.sounds.sniperAim.play({
            speed: player.sniper.elapsed >= SNIPER_AIM_TIME - 1e-9 ? 1.35 : 0.8,
          });
        }
        sound.sniperAim = false;
      }
      if (sound.chu === true) {
        play(audio.sounds.chu, leftOrCenterOrRight);
        sound.chu = false;
      }
    }
    const ball = this.physics.ball;
    const sound = ball.sound;
    let leftOrCenterOrRight = 0;
    if (this.isStereoSound) {
      if (ball.punchEffectX < GROUND_HALF_WIDTH) {
        leftOrCenterOrRight = -1;
      } else if (ball.punchEffectX > GROUND_HALF_WIDTH) {
        leftOrCenterOrRight = 1;
      }
    }
    if (sound.powerHit === true) {
      const hit = ball.redTrail ? audio.sounds.fire : audio.sounds.powerHit;
      play(hit, leftOrCenterOrRight);
      sound.powerHit = false;
    }
    if (sound.ballTouchesGround === true) {
      const landing = ball.redLanding
        ? audio.sounds.fireLanding
        : audio.sounds.ballTouchesGround;
      play(landing, leftOrCenterOrRight);
      sound.ballTouchesGround = false;
    }
  }

  /**
   * Called if restart button clicked
   */
  restart() {
    this.matchStats = null;
    this.physics.reversal = null;
    this.audio.reversal.reset(true);
    this.physics.fishing = null;
    this.audio.sounds.fishingFuse.stop();
    this.audio.timeStop.reset();
    this.physics.timeStop = null;
    this.physics.soloSide = null;
    this.view.selection.sprite.visible = false;
    this.smash.reset();
    for (const keyboard of this.keyboardArray) keyboard.bufferedAction = null;
    this.frameCounter = 0;
    this.noInputFrameCounter = 0;
    this.slowMotion.reset();
    this.view.menu.visible = false;
    this.view.game.visible = false;
    this.state = this.intro;
  }

  /** @return {boolean} */
  get isPracticeMode() {
    return this._isPracticeMode;
  }

  get scoringEnabled() {
    return !this.isPracticeMode && this.physics.soloSide === null;
  }

  setSkillCooldownMode(mode) {
    if (this.matchStats && mode !== this.matchStats.cooldown) {
      this.matchStats.cooldown = 'mixed';
    }
    this.physics.skillCooldownMode = mode;
    this.physics.updateSkillMode();
    this.view.selection.cooldownMode = mode;
  }

  /**
   * @param {boolean} bool true: turn on practice mode, false: turn off practice mode
   */
  set isPracticeMode(bool) {
    if (bool) this.matchStats = null;
    this._isPracticeMode = bool;
    this.physics.practiceMode = bool;
    this.physics.updateSkillMode();
    this.view.game.setCourt(this.physics.soloSide, this.scoringEnabled);
  }
}
