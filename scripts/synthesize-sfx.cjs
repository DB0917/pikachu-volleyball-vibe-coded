// Rebuild the original effects with node scripts/synthesize-sfx.cjs
const fs = require('node:fs');
const path = require('node:path');
const rate = 32000;
const tau = 2 * Math.PI;
const decay = (t, duration) => Math.exp(-t / duration);
// Integrate an exponentially falling pitch for a drum or laser sweep.
function sweep(t, start, end, time) {
  return Math.sin(
    tau * (end * t + (start - end) * time * (1 - decay(t, time)))
  );
}

function render(name, duration, gain, synth) {
  const n = Math.round(duration * rate);
  const wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(n * 2, 40);
  let seed = 407,
    low = 0,
    mid = 0;
  for (let i = 0; i < n; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    low += 0.047 * (noise - low);
    mid += 0.38 * (noise - mid);
    const t = i / rate;
    const signal = synth(t, low * 4, (mid - low) * 2, noise - mid);
    const fade = Math.min(1, t * 1800, (duration - t) * 65);
    wav.writeInt16LE(
      Math.round(32767 * gain * fade * Math.tanh(signal)),
      44 + i * 2
    );
  }
  fs.writeFileSync(
    path.join(__dirname, '../src/resources/assets/sounds', name + '.wav'),
    wav
  );
}

// A tight shell crack over the lower resonant thump of the ball.
function strike(t, band, air) {
  return (
    1.35 * sweep(t, 420, 96, 0.012) * decay(t, 0.055) +
    0.64 * sweep(t, 820, 295, 0.009) * decay(t, 0.026) +
    (band + air) * 1.6 * decay(t, 0.012)
  );
}
render(
  'spike',
  0.235,
  0.85,
  (t, low, band, air) => strike(t, band, air) + 0.32 * low * decay(t, 0.07)
);
render('fire-spike', 0.51, 0.97, (t, low, band, air) => {
  const roar =
    (1 - decay(t, 0.03)) * decay(t, 0.15) * (1 + 0.18 * Math.sin(145 * t));
  return (
    strike(t, band, air) +
    0.96 * sweep(t, 175, 54, 0.046) * decay(t, 0.116) +
    roar * (1.55 * low + 0.72 * band + 0.32 * sweep(t, 1450, 180, 0.072)) +
    air *
      0.64 *
      decay(t, 0.19) *
      Math.pow(Math.max(0, Math.sin(284 * t + Math.sin(97 * t))), 16)
  );
});
render(
  'fire-landing',
  0.32,
  0.8,
  (t, low, band, air) =>
    (1.4 * sweep(t, 220, 62, 0.019) + 0.9 * low) * decay(t, 0.068) +
    (air * 0.55 + band) * decay(t, 0.085) * (0.7 + 0.45 * Math.sin(188 * t))
);
render(
  'dash',
  0.21,
  0.67,
  (t, low, band, air) =>
    (1 - decay(t, 0.022)) *
    decay(t, 0.056) *
    (band * 1.55 + air * 0.85 + low * 0.64 + 0.46 * sweep(t, 1600, 115, 0.044))
);
// Short nonmusical warning pulse. Simulation schedules each repetition.
render(
  'sniper-aim',
  0.075,
  0.68,
  (t) =>
    (0.85 * Math.sin(tau * 1270 * t) + 0.23 * Math.sin(tau * 2540 * t)) *
    (1 - decay(t, 0.002)) *
    decay(t, 0.05)
);
render('skill-ready', 0.24, 0.32, (t) => {
  const note = (age, hz) =>
    age < 0
      ? 0
      : Math.min(1, age * 600) *
        decay(age, 0.046) *
        (Math.sin(tau * hz * age) + 0.24 * Math.sin(tau * hz * age * 2));
  return note(t, 987.77) + note(t - 0.058, 1479.98);
});

// The two sides of the escapement have different resonances. Each strike
// is followed by a much softer click as the mechanism settles.
for (const [name, pitch] of [
  ['time-tick', 1],
  ['time-tock', 0.73],
]) {
  render(name, 0.125, 0.8, (t, low, band, air) => {
    const click = (age) =>
      age < 0
        ? 0
        : (1.7 * band + air) * decay(age, 0.004) +
          sweep(age, 3200 * pitch, 2090 * pitch, 0.001) * decay(age, 0.012) +
          0.68 * Math.sin(tau * 927 * pitch * age) * decay(age, 0.022) +
          0.25 * Math.sin(tau * 4451 * pitch * age) * decay(age, 0.016);
    return click(t) + 0.36 * click(t - 0.014);
  });
}
render(
  'time-resume',
  0.22,
  0.55,
  (t, low, band) =>
    (band + sweep(t, 110, 1150, 0.081)) * decay(t, 0.044) +
    (low + sweep(t, 324, 75, 0.026)) * decay(t, 0.063)
);
