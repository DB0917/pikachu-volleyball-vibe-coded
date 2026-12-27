import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TimeStopAudio } from '../src/resources/js/time_stop_audio.js';
import { refract, waveRadius } from '../src/resources/js/time_stop_wave.js';

function setup() {
  const calls = [];
  const sounds = {};
  for (const name of ['bgm', 'chu', 'stopTime', 'tick', 'tock', 'resumeTime']) {
    sounds[name] = {};
    for (const op of ['play', 'pause', 'resume', 'stop']) {
      sounds[name][op] = () => calls.push(name + '.' + op);
    }
  }
  return {
    audio: new TimeStopAudio(sounds),
    calls,
    stop: { duration: 5, remaining: 5 },
  };
}

test('clock alternates every half game second without replaying paused beats', () => {
  for (const fps of [20, 25, 30]) {
    const { audio, calls, stop } = setup();
    for (let i = 0; i < 5 * fps; i++) {
      audio.update(stop);
      audio.update(stop);
      stop.remaining -= 1 / fps;
    }
    assert.equal(calls[0], 'bgm.pause');
    assert.ok(calls.includes('chu.stop'));
    assert.deepEqual(
      calls.filter((c) => c.endsWith('.play')),
      [
        'stopTime.play',
        'tick.play',
        'tock.play',
        'tick.play',
        'tock.play',
        'tick.play',
        'tock.play',
        'tick.play',
        'tock.play',
        'tick.play',
      ]
    );
    audio.update(null);
    audio.update(null);
    assert.deepEqual(calls.slice(-5), [
      'stopTime.stop',
      'tick.stop',
      'tock.stop',
      'bgm.resume',
      'resumeTime.play',
    ]);
  }
});

test('an early hit cuts off the opening and a consecutive cast keeps music paused', () => {
  const { audio, calls, stop } = setup();
  audio.update(stop);
  audio.update({ duration: 5, remaining: 5 });
  assert.deepEqual(
    calls.filter((c) => c.startsWith('bgm.')),
    ['bgm.pause']
  );
  audio.update(null);
  assert.deepEqual(calls.slice(-5), [
    'stopTime.stop',
    'tick.stop',
    'tock.stop',
    'bgm.resume',
    'resumeTime.play',
  ]);
});

test('restart clears the clock and discards paused music without a release cue', () => {
  const { audio, calls, stop } = setup();
  audio.update(stop);
  audio.reset();
  audio.update(null);
  assert.deepEqual(calls.slice(-2), ['bgm.resume', 'bgm.stop']);
  assert.ok(!calls.includes('resumeTime.play'));
  audio.update(stop);
  assert.equal(calls.filter((c) => c === 'bgm.pause').length, 2);
});

test('the wave inverts distant pixels, bends the court and clears both corners', () => {
  const source = new Uint8ClampedArray(432 * 304 * 4);
  const output = new Uint8ClampedArray(source.length);
  for (let i = 0; i < source.length; i += 4) {
    source[i] = (i / 4) % 251;
    source[i + 1] = 66;
    source[i + 2] = 22;
    source[i + 3] = 255;
  }
  for (const stop of [
    { x: 32, y: 244 },
    { x: 400, y: 90 },
  ]) {
    const at = (x) => (stop.y * 432 + x) * 4;
    const dir = stop.x < 216 ? 1 : -1;
    const near = at(stop.x + 88 * dir);
    const far = at(stop.x + 206 * dir);
    refract(source, output, stop, 100);
    assert.equal(output[at(stop.x)], source[at(stop.x)]);
    assert.notEqual(output[near], source[near]);
    assert.deepEqual(
      [...output.slice(far, far + 4)],
      [255 - source[far], 189, 233, 255]
    );
    assert.equal(waveRadius(stop, 0), 0);
    assert.ok(waveRadius(stop, 0.2) < waveRadius(stop, 0.4));
    assert.ok(Number.isFinite(waveRadius(stop, 0.738)));
    assert.equal(waveRadius(stop, 0.739), Infinity);
    refract(source, output, stop, waveRadius(stop, 0.739));
    assert.deepEqual(output, source);
  }
});
