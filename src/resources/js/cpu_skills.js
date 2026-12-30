import { PlayerState } from './player_state.js';
import { chooseCpuDash } from './cpu_dash.js';
import { spikeVelocity } from './smash.js';
import { RED_SPIKE_SPEED, SNIPER_AIM_TIME, sniperVelocity } from './skills.js';

function onOwnHalf(player, x) {
  return x >= 216 === player.isPlayer2;
}

export function cpuWantsReversal(player, ball, predictLandingX) {
  const { x, y, xVelocity, yVelocity } = ball;
  const incoming = player.isPlayer2 ? xVelocity > 0 : xVelocity < 0;
  return (
    onOwnHalf(player, x) &&
    incoming &&
    yVelocity > 2 &&
    y > 72 &&
    !onOwnHalf(player, predictLandingX(x, y, -xVelocity, -yVelocity))
  );
}

// Try the next few ticks without a freeze. Save the skill for a ball
// that will land on our half before a normal run or jump can reach it.
export function cpuWantsTimeStop(player, ball, advanceBall) {
  if (
    !onOwnHalf(player, ball.x) ||
    ball.y < 84 ||
    ball.yVelocity <= 0 ||
    player.isCollisionWithBallHappened
  )
    return false;
  const future = {
    x: ball.x,
    y: ball.y,
    xVelocity: ball.xVelocity,
    yVelocity: ball.yVelocity,
  };
  let y = player.y;
  let vy = player.yVelocity;
  for (let tick = 1; tick <= 9; tick++) {
    if (advanceBall(future)) return onOwnHalf(player, future.x);
    y = Math.min(player.bounds.bottom, y + vy++);
    const highest =
      player.state === PlayerState.NORMAL
        ? y - 16 * tick + (tick * (tick - 1)) / 2
        : y;
    if (
      Math.abs(future.x - player.x) <= 32 + tick * 6 &&
      future.y >= highest - 32 &&
      future.y <= y + 32
    )
      return false;
  }
  return false;
}

export function steerFrozenCpu(player, ball, input) {
  const dx = ball.x - player.x;
  input.xDirection = Math.abs(dx) > 12 ? Math.sign(dx) : 0;
  input.yDirection = Math.abs(dx) < 52 && ball.y < player.y - 32 ? -1 : 0;
  input.powerHit = 0;
}

// Evaluate actual spike velocities, including the minimum lift on slow balls.
function aimSpike(player, ball, opponent, input, predictLandingX, speed) {
  const forward = player.isPlayer2 ? -1 : 1;
  let bestDistance = -1;
  for (const horizontal of [1, 0]) {
    for (const vertical of [1, 0, -1]) {
      const velocity = spikeVelocity(player, ball, horizontal, vertical);
      const landing = predictLandingX(
        ball.x,
        ball.y,
        velocity.x * speed,
        velocity.y * speed
      );
      const distance = Math.abs(landing - opponent.x);
      if (!onOwnHalf(player, landing) && distance > bestDistance) {
        bestDistance = distance;
        input.xDirection = horizontal * forward;
        input.yDirection = vertical;
      }
    }
  }
  return bestDistance >= 0;
}

// A dash locks movement, but the spike direction is still chosen on contact.
// Aim after moving so that changing the shot cannot steer us away from the ball.
export function aimCpuReturn(player, ball, opponent, input, predictLandingX) {
  input.powerHit = Number(
    aimSpike(player, ball, opponent, input, predictLandingX, 1)
  );
}

export function cpuFishingAim(player, opponent) {
  const forward = player.isPlayer2 ? -1 : 1;
  const opponentDepth = player.isPlayer2 ? 432 - opponent.x : opponent.x;
  return opponentDepth > 320 ? -forward : forward;
}

export function chooseCpuSkill(
  player,
  ball,
  opponent,
  input,
  predictLandingX,
  advanceBall
) {
  const skill = player.skill;
  if (skill.remaining !== 0 || player.gameEnded) return;
  const grounded = player.state === PlayerState.NORMAL;
  if (
    !grounded &&
    player.state !== PlayerState.JUMPING &&
    player.state !== PlayerState.POWER_HIT
  )
    return;

  if (skill.startDash) {
    chooseCpuDash(player, ball, opponent, input, advanceBall);
  } else if (skill.onPowerHit) {
    if (
      grounded ||
      Math.abs(ball.x - player.x) > 30 ||
      Math.abs(ball.y - player.y) > 32
    )
      return;
    if (
      aimSpike(player, ball, opponent, input, predictLandingX, RED_SPIKE_SPEED)
    )
      input.skillHit = 1;
  } else if (skill.updateSniper) {
    const aim = player.sniper;
    if (aim && aim.angle !== null) return;
    const velocity = sniperVelocity(player, ball);
    const forward = player.isPlayer2 ? -1 : 1;
    const hasAngle =
      velocity &&
      (ball.x - player.x) * forward > 48 &&
      velocity.x * forward > 15 &&
      !onOwnHalf(
        player,
        predictLandingX(ball.x, ball.y, velocity.x, velocity.y)
      );
    if (!aim) {
      if (!hasAngle) return;
      input.skillHit = 1;
      input.skillHeld = true;
    } else if (aim.elapsed < SNIPER_AIM_TIME - 1e-9 || !hasAngle) {
      if (aim.elapsed > 2.4) player.sniper = null;
      else input.skillHeld = true;
    }
  } else if (skill.hookBall) {
    // Leave enough flight time for the hook to reach the ball before it lands.
    if ((ball.y < 145 && ball.yVelocity < 9) || ball.yVelocity < -8) {
      input.skillHit = 1;
    }
  }
}
