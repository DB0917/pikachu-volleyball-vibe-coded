import { Texture } from '@pixi/core';

// The atlas uses flat yellow for the coat. Keep ink, cheeks, highlights and
// transparency intact. Portraits, gameplay and afterimages share each pose.
const variants = new WeakMap();

export function characterTexture(textures, character, state, index) {
  const source = textures[character.frames[state][index]];
  if (!character.color) return source;
  if (!variants.has(source)) variants.set(source, new Map());
  const cache = variants.get(source);
  if (cache.has(character)) return cache.get(character);

  const { x, y, width, height } = source.frame;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(
    source.baseTexture.getDrawableSource(),
    x,
    y,
    width,
    height,
    0,
    0,
    width,
    height
  );
  const pixels = ctx.getImageData(0, 0, width, height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === 255 && data[i + 1] === 255 && data[i + 2] === 0) {
      data.set(character.color, i);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = Texture.from(canvas, { resolution: 1 });
  cache.set(character, texture);
  return texture;
}
