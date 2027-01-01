import { Texture } from '@pixi/core';
import { Sprite } from '@pixi/sprite';
import { ASSETS_PATH } from './assets_path.js';
import { PlayerState } from './player_state.js';
import { characterTexture } from './character_texture.js';
import { SKILL_KEYS } from './skills.js';

const T = ASSETS_PATH.TEXTURES;
const INK = '#100e32';
const GOLD = '#ffeb27';
const COURT_LABELS = {
  zh: ['測試場', 'U  召回排球', '落地自動反彈', '單人練習・不計分'],
  en: [
    'Test Court',
    'U  Recall ball',
    'Ball bounces on landing',
    'Solo • No score',
  ],
  ko: [
    '테스트 코트',
    'U  공 회수',
    '바닥에서 자동 반사',
    '혼자 연습 • 점수 없음',
  ],
};
const LABELS = {
  zh: ['造型', '技能', '確定', '取消', '返回'],
  en: ['Skin', 'Skill', 'OK', 'Undo', 'Back'],
  ko: ['스킨', '기술', '확인', '취소', '뒤로'],
};
const CPU_LABELS = {
  zh: ['確認你的角色後，選擇 CPU 技能', '開始'],
  en: ['Ready up to choose the CPU skill', 'Start'],
  ko: ['플레이어 확인 후 CPU 기술 선택', '시작'],
};

// Five-pixel wide lettering, drawn directly on the original 432 x 304 grid.
const GLYPHS = {
  S: [15, 16, 16, 14, 1, 1, 30],
  V: [17, 17, 17, 17, 27, 14, 4],
};

function lettering(ctx, text, x, y, size) {
  for (const [pad, drop, color] of [
    [2, 3, INK],
    [1, 2, '#ce231a'],
    [1, 0, INK],
    [0, 0, GOLD],
  ]) {
    ctx.fillStyle = color;
    let left = x - ((text.length * 6 - 1) * size) / 2;
    for (const letter of text) {
      if (letter !== ' ')
        GLYPHS[letter].forEach((bits, row) => {
          for (let col = 0; col < 5; col++) {
            if (bits & (16 >> col)) {
              ctx.fillRect(
                Math.round(left + col * size + ((3 - row) * size) / 4) - pad,
                y + row * size + drop - pad,
                size + pad * 2,
                size + pad * 2
              );
            }
          }
        });
      left += 6 * size;
    }
  }
}

function box(ctx, x, y, w, h, edge, fill) {
  ctx.fillStyle = INK;
  ctx.fillRect(x + 2, y, w - 4, h + 2);
  ctx.fillRect(x, y + 2, w, h - 2);
  ctx.fillStyle = edge;
  ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
}

function label(ctx, text, x, y, size, color = 'white', maxWidth) {
  ctx.font =
    'bold ' + size + 'px "Microsoft JhengHei", "Malgun Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.fillText(text, x + 1, y + 1, maxWidth);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y, maxWidth);
}

export function testCourtLabel(recall = false) {
  const [title, hint] =
    COURT_LABELS[document.documentElement.lang] || COURT_LABELS.en;
  const canvas = document.createElement('canvas');
  canvas.width = 120;
  canvas.height = 20;
  const ctx = canvas.getContext('2d');
  if (recall) {
    box(ctx, 9, 0, 102, 18, '#576bb1', INK);
    label(ctx, hint, 60, 10, 12, GOLD);
  } else {
    // Match the red and white outlines of the two original menu textures.
    ctx.font =
      'italic 900 14px "Microsoft JhengHei", "Malgun Gothic", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.translate(60, 10);
    ctx.scale(Math.min(1.7, 106 / ctx.measureText(title).width), 1);
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'white';
    ctx.strokeText(title, 0, 0);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'red';
    ctx.strokeText(title, 0, 0);
    ctx.fillStyle = 'yellow';
    ctx.fillText(title, 0, 0);
  }
  return new Sprite(Texture.from(canvas, { resolution: 1 }));
}

// Paint the static arena once, on the same pixel grid as the game.
function arena() {
  const bg = document.createElement('canvas');
  bg.width = 432;
  bg.height = 304;
  const ctx = bg.getContext('2d');
  const bolt = (y) =>
    Math.round(
      y < 97
        ? 231 - y * 0.29
        : y < 175
        ? 203 + (y - 97) * 0.33
        : 229 - (y - 175) * 0.25
    );
  const pixels = ctx.createImageData(432, 278);
  for (let side = 0; side < 2; side++) {
    const x = side ? 331 : 101;
    const y = side ? 159 : 118;
    const palette = side
      ? ['#123a9c', '#155dc6', '#1883d6', '#4cefff', '#ccfffc']
      : ['#a41742', '#dc2941', '#f8502c', '#ffac27', '#fff7a4'];
    // Draw alternating rays and a striped sun behind each portrait.

    const colors = palette.map((hex) => parseInt(hex.slice(1), 16));
    for (let j = 0; j < 278; j++) {
      const seam = bolt(j);
      for (let i = side ? seam : 0; i < (side ? 432 : seam); i++) {
        const dx = i - x,
          dy = j - y;
        const r = Math.hypot(dx, dy);
        let c = Math.cos(18 * Math.atan2(dy, dx)) > 0.3 ? 2 : 1;
        if (r > 76 && i % 5 < 2 && j % 5 < 2) c--;
        if (r > 108) c = Math.max(0, c - 1);
        if (r < 63) c = 3;
        if (r < 60) c = 1;
        if (r < 57) c = dy < -15 || (dy + 60) % 10 > 2 + dy / 12 ? 4 : 3;
        const index = (j * 432 + i) * 4;
        const rgb = colors[c];
        pixels.data[index] = rgb >> 16;
        pixels.data[index + 1] = (rgb >> 8) & 255;
        pixels.data[index + 2] = rgb & 255;
        pixels.data[index + 3] = 255;
      }
    }
  }
  ctx.putImageData(pixels, 0, 0);
  for (let y = 0; y < 278; y++) {
    const x = bolt(y);
    for (const [offset, width, color] of [
      [-12, 24, INK],
      [-8, 16, '#ff7717'],
      [-8, 12, GOLD],
      [-7, 4, '#fff'],
    ]) {
      ctx.fillStyle = color;
      ctx.fillRect(x + offset, y, width, 1);
    }
  }
  ctx.fillStyle = INK;
  ctx.fillRect(0, 278, 432, 26);
  ctx.fillStyle = '#47487c';
  ctx.fillRect(0, 280, 432, 1);
  return bg;
}

const ICONS = {
  'fishing-tnt': [
    '         Y ',
    '        ow ',
    '       ow c',
    '      ow  c',
    '     ow   c',
    '    ow    r',
    '   ow rrr  ',
    '  ow rrrr  ',
    ' ow  wwwr  ',
    'ow   rrrr  ',
    '      rr   ',
  ],
  sniper: [
    '     w     ',
    '   ccwcc   ',
    '  c  w  c  ',
    ' c       c ',
    ' c   r   c ',
    'www rYr www',
    ' c   r   c ',
    ' c       c ',
    '  c  w  c  ',
    '   ccwcc   ',
    '     w     ',
  ],
  'time-stop': [
    '   YYYYY   ',
    '  Y  w  Y  ',
    ' Y   w   Y ',
    'Y    w    Y',
    'Y    w    Y',
    'YY   Yw  YY',
    'Y      w  Y',
    'Y       w Y',
    ' Y       Y ',
    '  Y  Y  Y  ',
    '   YYYYY   ',
  ],
  'red-spike': [
    '      r    ',
    '     rr    ',
    '    ror  r ',
    ' r  roorr  ',
    ' rrroooror ',
    ' roooYooor ',
    'rorooYYooor',
    'rooYYYwYoor',
    ' roYYwwYYr ',
    ' roYwwwYo  ',
    '   oYYo    ',
  ],
  reversal: [
    '       c   ',
    '       wc  ',
    ' cccccwwwc ',
    'c      wc  ',
    'c      c  Y',
    'c  Y      Y',
    '  Yw      Y',
    ' YwwwYYYYY ',
    '  Yw       ',
    '   Y       ',
  ],
  dash: [
    '   c   c   ',
    '   wc  wc  ',
    ' c  wc  wc ',
    '  cc wcc wc',
    'cc   wwc ww',
    '  cc wcc wc',
    ' c  wc  wc ',
    '   wc  wc  ',
    '   c   c   ',
  ],
  none: [
    '   bbbbb   ',
    '  b     b  ',
    ' b      wb ',
    'b      ww b',
    'b     ww  b',
    'b    ww   b',
    'b   ww    b',
    ' b ww    b ',
    '  b     b  ',
    '   bbbbb   ',
  ],
};
const PIXELS = {
  r: '#ff263e',
  o: '#ff7a17',
  Y: GOLD,
  w: 'white',
  c: '#38dcff',
  b: '#919ac8',
};
function icon(ctx, id, x, y) {
  const rows = ICONS[id] || ICONS.none;
  y -= rows.length;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === ' ') continue;
      ctx.fillStyle = PIXELS[row[i]];
      ctx.fillRect(x - 11 + i * 2, y + j * 2, 2, 2);
    }
  });
}

// Each player can turn their wheel again while the last step is settling.
class Reel {
  sample(choice, tick) {
    if (this.choice !== choice || choice.ready) {
      this.choice = choice;
      this.from = this.to = choice.skillTurn;
      this.start = tick;
    }
    const t = Math.min(1, Math.max(0, (tick - this.start) / 4));
    const position = this.to + (this.from - this.to) * Math.pow(1 - t, 3);
    if (this.to !== choice.skillTurn) {
      this.start = tick;
      this.from = position;
      this.to = choice.skillTurn;
    }
    return position;
  }
}

export class SelectionView {
  constructor(resources) {
    this.textures = resources[ASSETS_PATH.SPRITE_SHEET].textures;
    this.lang = document.documentElement.lang;
    this.reels = [new Reel(), new Reel()];
    this.background = arena();
    this.labels = LABELS[this.lang] || LABELS.en;
    const canvas = document.createElement('canvas');
    canvas.width = 432;
    canvas.height = 304;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.sprite = new Sprite(Texture.from(canvas, { resolution: 1 }));
    this.sprite.visible = false;
  }

  image(path, x, y, width, height, flip = false) {
    this.blit(this.textures[path], x, y, width, height, flip);
  }

  blit({ frame, baseTexture }, x, y, width, height, flip = false) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x + (flip ? width : 0), y);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(
      baseTexture.getDrawableSource(),
      frame.x,
      frame.y,
      frame.width,
      frame.height,
      0,
      0,
      width,
      height
    );
    ctx.restore();
  }

  draw(choices, tick, soloSide = null) {
    const ctx = this.ctx;
    ctx.drawImage(this.background, 0, 0);
    for (let i = 0; i < 2; i++) {
      const x = i ? 331 : 101;
      const y = i ? 159 : 118;
      for (const [dx, dy] of [
        [-76, -35],
        [74, 12],
        [-65, 26],
        [62, -44],
      ]) {
        const size = Math.round(3 + 2 * Math.cos(tick * 0.24 + dx));
        ctx.fillStyle = i ? '#afffff' : '#fff49c';
        ctx.fillRect(x + dx - size, y + dy, size * 2 + 1, 1);
        ctx.fillRect(x + dx, y + dy - size, 1, size * 2 + 1);
      }
      if (soloSide === null || i === soloSide)
        this.side(choices[i], i, x, y, tick, choices[1 - i]);
      else this.court(x, y, tick);
    }
    if (soloSide === null) lettering(ctx, 'VS', 216, 120, 5);
    label(ctx, 'Backspace', 216, 287, 10, '#bfc1ef');
    label(ctx, this.labels[4], 216, 297, 9, '#bfc1ef');
    this.sprite.texture.baseTexture.update();
  }

  court(x, y, tick) {
    const [title, hint, bounce, solo] =
      COURT_LABELS[this.lang] || COURT_LABELS.en;
    const ctx = this.ctx;
    const top = x > 216 ? 43 : 29;
    box(ctx, x - 73, top - 16, 146, 32, GOLD, INK);
    label(ctx, title, x, top + 1, 18, GOLD);
    const height = Math.round(63 * Math.abs(Math.sin(tick / 11)));
    this.image(T.SHADOW, x - 24, y + 43, 48, 10);
    this.image(
      T.BALL(Math.floor(tick / 4) % 5),
      x - 27,
      y - 7 - height,
      54,
      54
    );
    const bottom = x > 216 ? 245 : 234;
    box(ctx, x - 86, bottom - 23, 172, 46, '#a7cfef', INK);
    label(ctx, solo, x, bottom - 8, 13, GOLD);
    label(ctx, bounce, x, bottom + 10, 12);
    label(ctx, hint, x, 292, 13, '#7fffe2');
  }

  side(choice, side, x, y, tick, otherChoice) {
    const ctx = this.ctx;
    const edge = side ? '#68faff' : '#ffbc70';
    const color = side ? '#134eb4' : '#ce1f37';
    const tag = choice.cpu ? 'CPU' : side ? '2P' : '1P';
    const poses = choice.character.frames;
    const state = choice.ready ? PlayerState.WON : PlayerState.NORMAL;
    const phase = Math.floor(tick / 4) % 8;
    const pose = choice.ready
      ? poses[state].length - 1
      : Math.min(phase, 8 - phase) % poses[state].length;
    const texture = characterTexture(
      this.textures,
      choice.character,
      state,
      pose
    );
    this.image(T.SHADOW, x - 41, y + 46, 82, 12);
    this.blit(texture, x - 62, y - 62, 124, 124, Boolean(side));
    // Put the nameplate on the edge nearest the skill reel.
    const plate = side ? 89 : 188;
    box(ctx, x - 61, plate - 10, 122, 20, choice.ready ? '#63ffb5' : edge, INK);
    ctx.fillStyle = color;
    ctx.fillRect(x - 58, plate - 7, 36, 14);
    label(ctx, tag, x - 40, plate + 1, 12);
    const name = choice.character.name;
    label(
      ctx,
      (choice.profile && choice.profile.name) ||
        (choice.ready ? 'READY!' : name[this.lang] || name.en),
      x + 16,
      plate + 1,
      13,
      choice.ready ? '#63ffb5' : 'white',
      76
    );
    this.roster(choice, x, side ? 229 : 9, side);
    this.wheel(choice, x, side ? 40 : 237, side, tick);
    const labels = this.labels;
    const [cpuWait, cpuStart] = CPU_LABELS[this.lang] || CPU_LABELS.en;
    if (choice.editableCpu && !choice.ready) {
      const controls = side ? 'R/F' : '▲▼';
      const confirm = side ? 'Z' : 'ENTER';
      label(
        ctx,
        otherChoice.ready
          ? `${controls} ${labels[1]}    ${confirm} ${cpuStart}`
          : cpuWait,
        x,
        292,
        11,
        otherChoice.ready ? GOLD : '#bfc1ef'
      );
      return;
    }
    if (choice.cpu) {
      label(ctx, 'CPU   READY!', x, 292, 13, '#63ffb5');
      return;
    }
    const key = side ? 'ENTER' : 'Z';
    if (choice.ready) {
      label(
        ctx,
        otherChoice.editableCpu ? 'READY!' : key + '  ' + labels[3],
        x,
        292,
        12,
        '#63ffb5'
      );
    } else {
      label(ctx, (side ? '◀▶ ' : 'D/G ') + labels[0], x - 61, 292, 11);
      label(ctx, (side ? '▲▼ ' : 'R/F ') + labels[1], x - 4, 292, 11);
      label(ctx, key + ' ' + labels[2], x + 61, 292, 11, GOLD);
    }
  }

  roster(choice, x, y, side) {
    const ctx = this.ctx;
    const first = Math.floor(choice.characterIndex / 4) * 4;
    for (let i = 0; i < 4; i++) {
      const character = choice.characters[first + i];
      const active = choice.characterIndex === first + i;
      const left = x - 86 + i * 44;
      const frame = active ? (choice.ready ? '#63ffb5' : GOLD) : '#817eaa';
      box(ctx, left, y, 40, 40, frame, active ? '#fff1b1' : '#302f60');
      if (!character) continue;
      const pose = characterTexture(
        this.textures,
        character,
        PlayerState.NORMAL,
        0
      );
      this.blit(pose, left + 3, y + 3, 34, 34, Boolean(side));
      if (active) {
        ctx.fillStyle = frame;
        for (const dx of [-2, 34])
          for (const dy of [-2, 34]) {
            ctx.fillRect(left + dx, y + dy, 8, 8);
          }
      }
    }
  }

  wheel(choice, x, y, side, tick) {
    const ctx = this.ctx;
    const center = this.reels[side].sample(choice, tick);
    // Draw the foreshortened neighbours first and the front of the drum last.
    const rows = [];
    for (let n = Math.floor(center) - 1; n <= Math.ceil(center) + 1; n++) {
      if (Math.abs(n - center) < 1.5) rows.push(n);
    }
    rows.sort((a, b) => Math.abs(b - center) - Math.abs(a - center));
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 92, y - 36, 184, 72);
    ctx.clip();
    for (const turn of rows) {
      const skill = choice.skillAt(turn);
      const d = turn - center;
      const distance = Math.abs(d);
      const focus = Math.max(0, 1 - distance);
      const cy = y + Math.round(d * 28);
      const half = Math.round(71 + 13 * focus);
      const h = Math.round(8 + 10 * focus);
      const edge = focus > 0.5 ? (choice.ready ? '#63ffb5' : GOLD) : '#696c99';
      // Stepped bevel on the two receding faces.
      for (let row = -h; row < h; row++) {
        const inset = Math.floor((1 - focus) * (h + row * Math.sign(d)) * 0.7);
        const w = half - inset;
        const border = Math.min(row + h, h - 1 - row);
        ctx.fillStyle = INK;
        ctx.fillRect(x - w, cy + row, w * 2, 1);
        if (border >= 2) {
          ctx.fillStyle = edge;
          ctx.fillRect(x - w + 2, cy + row, w * 2 - 4, 1);
        }
        if (border >= 3) {
          ctx.fillStyle = focus > 0.5 ? '#202044' : '#343251';
          ctx.fillRect(x - w + 4, cy + row, w * 2 - 8, 1);
        }
      }
      const name = skill.name[this.lang] || skill.name.en;
      if (focus > 0.55) {
        icon(ctx, skill.id, x - 61, cy);
        const wins = skill.requiredWins;
        const winsHint =
          wins &&
          ({ zh: `累計${wins}勝`, ko: `${wins}승` }[this.lang] ||
            `${wins} WINS`);
        const hint =
          this.cooldownMode === 'time' && skill.cooldownSeconds
            ? `CD ${skill.cooldownSeconds}s`
            : winsHint;
        label(
          ctx,
          skill.capacity ? name + ' ×' + skill.capacity : name,
          x + 10,
          cy + (hint ? -6 : 1),
          14
        );
        if (hint) {
          const trigger =
            (skill.trigger[this.lang] || skill.trigger.en) +
            ' ' +
            SKILL_KEYS[side].label;
          label(ctx, trigger + '  ' + hint, x + 12, cy + 8, 10, '#ffdc78');
        }
      } else {
        label(ctx, name, x, cy + 1, 10, '#b7b7df');
      }
    }
    ctx.restore();
    if (!choice.ready) {
      for (const dx of [-89, 89]) {
        label(ctx, '▲', x + dx, y - 8, 10, GOLD);
        label(ctx, '▼', x + dx, y + 8, 10, GOLD);
      }
    }
  }
}
