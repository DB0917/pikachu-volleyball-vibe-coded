import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { ASSETS_PATH } from '../src/resources/js/assets_path.js';
import { FrameClock } from '../src/resources/js/frame_clock.js';
import { PikaPhysics, PikaUserInput } from '../src/resources/js/physics.js';
import { ReversalAudio } from '../src/resources/js/reversal_audio.js';
import { TimeStopAudio } from '../src/resources/js/time_stop_audio.js';
import { reversalFrame } from '../src/resources/js/reversal_effect.js';
import { REVERSAL_DURATION, SKILLS } from '../src/resources/js/skills.js';

function setup() {
  const events = [];
  const music = [];
  const bgm = {
    volume: 0.2,
    paused: false,
    isPlaying: true,
    pause() {
      this.paused = true;
      this.isPlaying = false;
      music.push('pause');
    },
    resume() {
      this.paused = false;
      this.isPlaying = true;
      music.push('resume');
    },
    stop() {
      this.isPlaying = false;
      music.push('stop');
    },
  };
  const sounds = { bgm };
  for (const name of ['Pull', 'Turn', 'Lock', 'Launch']) {
    sounds['reversal' + name] = {
      play(options) {
        this.isPlaying = true;
        events.push({ name, speed: options && options.speed });
      },
      pause() {
        this.paused = true;
        this.isPlaying = false;
      },
      resume() {
        this.paused = false;
        this.isPlaying = true;
      },
      stop() {
        this.isPlaying = false;
      },
    };
  }
  return { audio: new ReversalAudio(sounds), sounds, events, bgm, music };
}

test('the six clicks follow visible turns and the impact follows the gold flash', () => {
  for (const normalFPS of [20, 25, 30, 60]) {
    const { audio, events } = setup();
    const clock = new FrameClock();
    const cast = { elapsed: 0, vx: 2, vy: -9 };
    const game = {
      normalFPS,
      gameLoop() {
        cast.elapsed += 1 / normalFPS;
        if (cast.elapsed >= REVERSAL_DURATION - 1e-9) audio.release();
      },
      drawFrame(fraction) {
        const frame = reversalFrame(cast, fraction / normalFPS);
        audio.update(frame);
        audio.update(frame);
        assert.equal(
          events.filter((e) => e.name === 'Turn').length,
          frame.turns
        );
        assert.equal(
          events.filter((e) => e.name === 'Lock').length,
          Number(frame.locked)
        );
      },
    };
    audio.start();
    for (let i = 0; i < 120; i++) clock.advance(1000 / 60, game);
    assert.deepEqual(
      events.map((e) => e.name),
      ['Pull', ...Array(6).fill('Turn'), 'Lock', 'Launch']
    );
    const clicks = events.filter((e) => e.name === 'Turn');
    for (let i = 1; i < clicks.length; i++) {
      assert.ok(clicks[i].speed > clicks[i - 1].speed);
    }
  }
});

test('pause and resume preserve the current cue, cancellation never launches', () => {
  const { audio, events, sounds } = setup();
  audio.start();
  audio.setPaused(true);
  assert.equal(sounds.reversalPull.paused, true);
  audio.setPaused(false);
  assert.equal(sounds.reversalPull.isPlaying, true);
  const frame = reversalFrame({ elapsed: 1.12, vx: 1, vy: 0 }, 0);
  audio.update(frame);
  audio.setPaused(true);
  audio.reset();
  audio.setPaused(false);
  audio.update(frame);
  audio.release();
  assert.ok(audio.effects.every((s) => !s.isPlaying && !s.paused));
  assert.deepEqual(
    events.map((e) => e.name),
    ['Pull', 'Turn']
  );
  audio.start();
  audio.update(reversalFrame({ elapsed: 0.54, vx: -1, vy: 0 }, 0));
  assert.equal(events.at(-1).speed, 0.88);
});

test('music fades out, holds through launch and fades back after the first moving tick', () => {
  for (const fps of [20, 25, 30, 60]) {
    const { audio, bgm, music } = setup();
    const game = new PikaPhysics(false, false);
    game.practiceMode = true;
    game.player1.skill = SKILLS.find((s) => s.id === 'reversal').create();
    Object.assign(game.ball, { x: 120, y: 100, xVelocity: 9, yVelocity: 1 });
    const inputs = [new PikaUserInput(), new PikaUserInput()];
    inputs[0].skillHit = 1;
    game.runEngineForNextFrame(inputs, 1 / fps);
    inputs[0].skillHit = 0;
    audio.start();
    audio.advanceMusic(0.08);
    assert.equal(bgm.volume, 0.1);
    audio.advanceMusic(0.08);
    assert.equal(bgm.volume, 0);
    while (game.reversal) {
      audio.advanceMusic(1 / fps);
      game.advanceReversal(1 / fps);
    }
    audio.release();
    audio.advanceMusic(1 / fps);
    assert.equal(game.ball.x, 120);
    assert.equal(game.ball.xVelocity, -9);
    assert.deepEqual(music, ['pause']);
    game.runEngineForNextFrame(inputs, 1 / fps);
    assert.equal(game.ball.x, 111);
    audio.resumeMusic();
    assert.equal(bgm.volume, 0);
    audio.advanceMusic(0.2);
    assert.equal(bgm.volume, 0.1);
    audio.advanceMusic(0.2);
    assert.equal(bgm.volume, 0.2);
    assert.deepEqual(music, ['pause', 'resume']);
  }
});

test('chained reversals stay silent and recall restores the current music preference', () => {
  const { audio, music, bgm } = setup();
  audio.start();
  audio.advanceMusic(0.3);
  audio.release();
  audio.start();
  audio.advanceMusic(0.5);
  audio.setPaused(true);
  audio.setPaused(false);
  assert.deepEqual(music, ['pause']);
  bgm.muted = true;
  audio.reset();
  audio.advanceMusic(0.5);
  assert.deepEqual(music, ['pause', 'resume']);
  assert.equal(bgm.volume, 0.2);
  assert.equal(bgm.muted, true);
});

test('an immediate time stop keeps music silent until play resumes', () => {
  const { audio, sounds, music, bgm } = setup();
  const cue = { play() {}, stop() {} };
  const clock = new TimeStopAudio({
    bgm,
    stopTime: cue,
    tick: cue,
    tock: cue,
    resumeTime: cue,
  });
  audio.start();
  audio.advanceMusic(0.2);
  audio.release();
  clock.update({ duration: 5, remaining: 5 });
  assert.equal(bgm.volume, 0);
  assert.equal(bgm.paused, true);
  assert.ok(!music.includes('resume'));
  clock.update(null);
  audio.resumeMusic();
  assert.equal(bgm.volume, 0);
  audio.advanceMusic(0.4);
  assert.equal(sounds.bgm.volume, 0.2);
  assert.equal(music.filter((op) => op === 'resume').length, 1);
});

test('a new reversal during fade-in keeps the current level and restart clears the fade', () => {
  const { audio, bgm, music } = setup();
  audio.start();
  audio.advanceMusic(0.2);
  audio.release();
  audio.resumeMusic();
  audio.advanceMusic(0.2);
  audio.setPaused(true);
  assert.equal(bgm.paused, true);
  audio.setPaused(false);
  audio.start();
  assert.equal(bgm.volume, 0.1);
  audio.advanceMusic(0.1);
  assert.equal(bgm.paused, true);
  audio.reset(true);
  audio.advanceMusic(1);
  assert.deepEqual(music.slice(-2), ['resume', 'stop']);
  assert.equal(bgm.isPlaying, false);
  assert.equal(bgm.paused, false);
  assert.equal(bgm.volume, 0.2);
});

test('all reversal cues are preloaded WAVs with an immediate attack', () => {
  for (const name of ['PULL', 'TURN', 'LOCK', 'LAUNCH']) {
    const file = ASSETS_PATH.SOUNDS['REVERSAL_' + name];
    const wav = readFileSync(new URL('../src/zh/' + file, import.meta.url));
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.readUInt32LE(40), wav.length - 44);
    const firstMs = wav.readUInt32LE(24) / 1000;
    let peak = 0;
    for (let i = 0; i < firstMs; i++)
      peak = Math.max(peak, Math.abs(wav.readInt16LE(44 + i * 2)));
    assert.ok(peak > 1000);
  }
});
