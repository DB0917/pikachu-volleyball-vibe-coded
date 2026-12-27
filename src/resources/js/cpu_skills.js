import { PlayerState } from './player_state.js';
import { RED_SPIKE_SPEED, SNIPER_AIM_TIME, sniperVelocity } from './skills.js';

function onOwnHalf(player, x) {
  return x >= 216 === player.isPlayer2;
}

export function cpuWantsTimeStop(player, ball) {
  return (
    onOwnHalf(player, ball.x) &&
    ball.y >= 84 &&
    ball.y <= 232 &&
    ball.yVelocity > 1 &&
    (Math.abs(ball.x - player.x) > 34 || ball.yVelocity >= 13)
  );
}

export function steerFrozenCpu(player, ball, input) {
  const dx = ball.x - player.x;
  input.xDirection = Math.abs(dx) > 12 ? Math.sign(dx) : 0;
  input.yDirection = Math.abs(dx) < 52 && ball.y < player.y - 26 ? -1 : 0;
  input.powerHit = 0;
}

export function cpuFishingAim(player, opponent) {
  const forward = player.isPlayer2 ? -1 : 1;
  const opponentDepth = player.isPlayer2 ? 432 - opponent.x : opponent.x;
  return opponentDepth > 320 ? -forward : forward;
}

export function chooseCpuSkill(player, ball, opponent, input, predictLandingX) {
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
    const dx = ball.expectedLandingPointX - player.x;
    if (
      grounded &&
      !player.dash &&
      onOwnHalf(player, ball.expectedLandingPointX) &&
      Math.abs(dx) >= 54 &&
      ball.y > 95 &&
      ball.yVelocity > 4
    ) {
      input.xDirection = Math.sign(dx);
      input.skillDirection = { xDirection: input.xDirection, yDirection: 0 };
      input.powerHit = 0;
      input.skillHit = 1;
    }
  } else if (skill.onPowerHit) {
    if (
      grounded ||
      Math.abs(ball.x - player.x) > 30 ||
      Math.abs(ball.y - player.y) > 32
    )
      return;
    const forward = ball.x < 216 ? 1 : -1;
    let bestDistance = -1;
    for (const horizontal of [1, 0]) {
      for (const vertical of [1, 0, -1]) {
        const landing = predictLandingX(
          ball.x,
          ball.y,
          forward * (horizontal + 1) * 10 * RED_SPIKE_SPEED,
          Math.max(15, Math.abs(ball.yVelocity)) *
            vertical *
            2 *
            RED_SPIKE_SPEED
        );
        const distance = Math.abs(landing - opponent.x);
        if (!onOwnHalf(player, landing) && distance > bestDistance) {
          bestDistance = distance;
          input.xDirection = horizontal * forward;
          input.yDirection = vertical;
          input.skillHit = 1;
        }
      }
    }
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
