import { Texture } from '@pixi/core';
import { Sprite } from '@pixi/sprite';
import { SKILL_KEYS, SNIPER_AIM_TIME } from './skills.js';
import { RedSpikeEffect } from './red_spike_effect.js';
import { drawTimeStop } from './time_stop_effect.js';
import { DashTrail, drawDash } from './dash_effect.js';
import { drawSniper, SniperTrail } from './sniper_effect.js';
import { ASSETS_PATH } from './assets_path.js';
import { drawFishing } from './fishing_effect.js';

// Render at court resolution. Keep the key and progress on the sand, below
// the players' shadows and clear of the FPS display in the right corner.
function meter(ctx, side, skill, aimCharge) {
  const { remaining, requiredWins, timeBased, cooldownSeconds } = skill;
  if (!requiredWins) return;
  const ready = remaining === 0;
  const aiming = aimCharge !== null;
  const key = SKILL_KEYS[side].label;
  const stacked = skill.capacity && !skill.freeUse;
  const keyWidth = side ? 47 : 19;
  const width = keyWidth + (stacked ? 74 : 58);
  const x = (side ? 324 : 108) - Math.floor(width / 2);
  const y = 282;
  ctx.fillStyle = '#140d27';
  ctx.fillRect(x + 2, y, width - 4, 20);
  ctx.fillRect(x, y + 2, width, 16);
  ctx.fillStyle = aiming ? '#105ec6' : ready ? '#d41b30' : '#403b60';
  ctx.fillRect(x + 2, y + 2, keyWidth, 13);
  ctx.fillStyle = aiming ? '#47ddff' : ready ? '#ff8055' : '#726f93';
  ctx.fillRect(x + 2, y + 2, keyWidth, 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 11px monospace';
  ctx.fillStyle = '#fff';
  ctx.fillText(key, x + 2 + Math.floor(keyWidth / 2), y + 9);
  ctx.fillStyle = aiming ? '#8dffff' : ready ? '#ffeb27' : '#ff9980';
  if (stacked) {
    const { charges, capacity, secondsLeft } = skill;
    const timer =
      timeBased && secondsLeft
        ? ' ' + (Math.ceil(secondsLeft * 10) / 10).toFixed(1) + 's'
        : '';
    ctx.fillText(`${charges}/${capacity}${timer}`, x + keyWidth + 38, y + 9);
    const segment = Math.floor((width - 2) / capacity);
    for (let i = 0; i < capacity; i++) {
      const left = x + 2 + i * segment;
      ctx.fillStyle = i < charges ? '#ffdd31' : '#503859';
      ctx.fillRect(left, y + 16, segment - 2, 2);
      if (i === charges && timeBased) {
        ctx.fillStyle = '#ff8334';
        ctx.fillRect(
          left,
          y + 16,
          Math.floor((segment - 2) * (1 - secondsLeft / cooldownSeconds)),
          2
        );
      }
    }
    return;
  }
  ctx.fillText(
    aiming
      ? aimCharge >= 1
        ? 'FIRE'
        : 'AIM'
      : ready
      ? 'READY'
      : timeBased
      ? (Math.ceil(remaining * 10) / 10).toFixed(1) + 's'
      : `${requiredWins - remaining}/${requiredWins}W`,
    x + keyWidth + 30,
    y + 9
  );
  ctx.fillStyle = '#502339';
  ctx.fillRect(x + 2, y + 16, width - 4, 2);
  ctx.fillStyle = aiming ? '#008cff' : ready ? '#ff3b1a' : '#ffad22';
  const charge = aiming
    ? aimCharge
    : 1 - remaining / (timeBased ? cooldownSeconds : requiredWins);
  ctx.fillRect(x + 2, y + 16, Math.round((width - 4) * charge), 2);
}

export class SkillView {
  constructor(resources) {
    const canvas = document.createElement('canvas');
    canvas.width = 432;
    canvas.height = 304;
    this.ctx = canvas.getContext('2d');
    this.sprite = new Sprite(Texture.from(canvas, { resolution: 1 }));
    this.sprite.visible = false;
    // A separate layer lets the rifle move from behind the body to the paw.
    const front = document.createElement('canvas');
    front.width = canvas.width;
    front.height = canvas.height;
    this.front = front.getContext('2d');
    this.weapon = new Sprite(Texture.from(front, { resolution: 1 }));
    this.weapon.visible = false;
    this.fishingArt = {
      rod: resources[ASSETS_PATH.FISHING_ROD].data,
      tnt: resources[ASSETS_PATH.FISHING_TNT].data,
    };
    this.redSpike = new RedSpikeEffect();
    this.sniperTrail = new SniperTrail();
    this.hadEffect = false;
    this.progress = ['', ''];
    this.dashTrails = [new DashTrail(), new DashTrail()];
  }

  capturePlayers({ player1, player2 }, game, snap) {
    this.dashTrails[0].capture(player1, game.player1, snap);
    this.dashTrails[1].capture(player2, game.player2, snap);
  }

  draw(players, game, fraction, stop, elapsedSeconds, flashing, fishing) {
    const armed = players.some((player) => player.sniper);
    this.weapon.visible = Boolean(armed || fishing) && !flashing;
    const hasEffect =
      armed ||
      Boolean(fishing) ||
      this.sniperTrail.path.length > 0 ||
      Boolean(stop) ||
      this.redSpike.visible ||
      this.dashTrails.some((trail) => trail.visible);
    let dirty = hasEffect || this.hadEffect;
    this.hadEffect = hasEffect;
    for (let i = 0; i < 2; i++) {
      const skill = players[i].skill;
      const { remaining, requiredWins, timeBased, cooldownSeconds } = skill;
      const value =
        skill.capacity && !skill.freeUse
          ? `${skill.charges}/${skill.capacity}:${
              timeBased ? Math.ceil(skill.secondsLeft * 10) : 'W'
            }`
          : timeBased
          ? `${Math.ceil(remaining * 10)}/${cooldownSeconds}s`
          : requiredWins
          ? `${remaining}/${requiredWins}W`
          : '';
      if (value !== this.progress[i]) dirty = true;
      this.progress[i] = value;
    }
    if (!dirty) return;
    this.sprite.visible = hasEffect || this.progress.some(Boolean);
    if (!this.sprite.visible) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, 432, 304);
    if (stop) {
      drawTimeStop(
        ctx,
        stop,
        stop.side === 0 ? game.player1 : game.player2,
        elapsedSeconds
      );
    }
    if (players[0].dash) drawDash(ctx, game.player1, players[0], fraction);
    if (players[1].dash) drawDash(ctx, game.player2, players[1], fraction);
    for (const trail of this.dashTrails) trail.draw(ctx, fraction);
    this.redSpike.draw(ctx, game.ball, fraction);
    this.sniperTrail.draw(ctx, game.ball);
    if (armed || fishing) {
      this.front.clearRect(0, 0, 432, 304);
      for (let side = 0; side < 2; side++) {
        const player = players[side];
        if (!player.sniper) continue;
        drawSniper(
          ctx,
          this.front,
          side ? game.player2 : game.player1,
          player,
          game.ball,
          stop || flashing ? 0 : elapsedSeconds
        );
      }
      if (fishing) {
        drawFishing(
          this.front,
          this.fishingArt,
          fishing,
          fishing.side ? game.player2 : game.player1,
          game.ball,
          fishing.elapsed + (stop || flashing ? 0 : elapsedSeconds)
        );
      }
      this.weapon.texture.baseTexture.update();
    }
    for (let i = 0; i < 2; i++) {
      const aim = players[i].sniper;
      const aimCharge =
        aim && aim.angle === null
          ? Math.min(1, (aim.elapsed + 1e-9) / SNIPER_AIM_TIME)
          : null;
      meter(ctx, i, players[i].skill, aimCharge);
    }
    this.sprite.texture.baseTexture.update();
  }
}
