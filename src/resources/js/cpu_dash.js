import {
  PlayerState,
  touchesBall,
  JUMP_SPEED,
  RUN_SPEED,
  PLAYER_HALF_LENGTH,
} from './player_state.js';
import { DashMotion } from './skills.js';
import { spikeVelocity } from './smash.js';

const SET_WINDOW = 12;

// Demand a larger opening before spending the last charge on offense.
function worthChasing(player, shot, flat) {
  if (!shot || shot.score <= (player.skill.charges === 1 ? 24 : 10))
    return false;
  // Repeating the same slow flat shot doesn't change the defender's read.
  return !flat || shot.yDirection === 1 || shot.xDirection !== 0;
}

function flight(ball) {
  const { x, y, xVelocity, yVelocity } = ball;
  return { x, y, xVelocity, yVelocity };
}

// Look for a quick finish that actually clears the net. Count the distance
// the defender could cover before landing, including their normal reach.
function bestFinish(player, ball, opponent, advanceBall) {
  const forward = player.isPlayer2 ? -1 : 1;
  let best = null;
  for (const vertical of [1, 0]) {
    for (const horizontal of [forward, 0]) {
      const v = spikeVelocity(player, ball, horizontal, vertical);
      const shot = { x: ball.x, y: ball.y, xVelocity: v.x, yVelocity: v.y };
      for (let tick = 1; tick <= 21; tick++) {
        if (advanceBall(shot)) {
          if ((shot.x - 216) * forward <= 0) break;
          const margin =
            Math.abs(shot.x - opponent.x) -
            PLAYER_HALF_LENGTH -
            RUN_SPEED * tick;
          const score = margin + (vertical ? 12 : 0);
          if (!best || score > best.score) {
            best = { xDirection: horizontal, yDirection: vertical, score };
          }
          break;
        }
        // A net bounce or a long rebound gives the defender time to reset.
        if (shot.yVelocity < 0 || shot.xVelocity * forward < 0) break;
      }
    }
  }
  return best;
}

export function aimDashFinish(player, ball, opponent, input, advanceBall) {
  const shot = bestFinish(player, ball, opponent, advanceBall);
  if (!shot) return false;
  input.xDirection = shot.xDirection;
  input.yDirection = shot.yDirection;
  input.powerHit = 1;
  return true;
}

// Search only legal second touches. Walk under a soft set, or let a slow
// flat spike get ahead before chasing it sideways. Each possible launch
// uses the same four movement steps and ball collisions as a human dash.
export function planDashCombo(player, ball, opponent, advanceBall) {
  const flat = ball.isPowerHit;
  if (flat && (ball.yVelocity !== 0 || Math.abs(ball.xVelocity) !== 10))
    return null;
  // On the final swing tick the engine returns to JUMPING before contact.
  // A second press can only start another spike on the following tick.
  const recovery =
    player.state === PlayerState.POWER_HIT
      ? player.delayBeforeNextFrame + 5 - player.frameNumber
      : 9;
  const forward = player.isPlayer2 ? -1 : 1;
  const path = [];
  const future = flight(ball);
  for (let tick = 1; tick <= SET_WINDOW; tick++) {
    if (advanceBall(future) || (future.x - 216) * forward > 0) break;
    path.push(flight(future));
  }
  const walk = searchChase(
    player,
    path,
    opponent,
    advanceBall,
    flat,
    recovery,
    -1
  );
  if (flat || player.y !== player.bounds.bottom || walk) return walk;
  // A high set may be beyond a ground dash. Jump after separation, then
  // dash near the apex, leaving the same charge available until launch.
  return searchChase(player, path, opponent, advanceBall, false, recovery, 2);
}

function searchChase(
  player,
  path,
  opponent,
  advanceBall,
  flat,
  recovery,
  jump
) {
  const { left, right, bottom } = player.bounds;
  const pos = { x: player.x, y: player.y, bounds: player.bounds };
  let vy = player.yVelocity;
  let separated = false;
  let best = null;
  for (let i = 0; i < path.length; i++) {
    const point = path[i];
    if (separated) {
      const dx = flat ? Math.sign(point.x - pos.x) : 0;
      const dy = flat ? 0 : -1;
      const dash = new DashMotion(pos, dx, dy);
      for (let j = 1; j < dash.path.length && i + j <= path.length; j++) {
        const contact = path[i + j - 1];
        if (!touchesBall(contact, dash.path[j], true)) continue;
        if (flat && i + j === recovery) break;
        const shot = bestFinish(player, contact, opponent, advanceBall);
        if (worthChasing(player, shot, flat)) {
          const score = shot.score - (i + j);
          if (!best || score > best.score) {
            best = {
              score,
              path,
              launch: i,
              index: 0,
              dx,
              dy,
              jump,
              contact: i + j - 1,
            };
          }
        }
        break;
      }
    }
    // A horizontal air dash locks height. It cannot finish a flat chase
    // after landing. A rising set can still be followed from the ground.
    const walk = flat ? 0 : Math.sign(point.x - pos.x);
    point.walk = walk;
    pos.x = Math.max(left, Math.min(right, pos.x + RUN_SPEED * walk));
    if (i === jump) vy = JUMP_SPEED;
    pos.y = Math.min(bottom, pos.y + vy);
    vy = pos.y === bottom ? 0 : vy + 1;
    if (flat && pos.y === bottom) break;
    if (!touchesBall(point, pos)) separated = true;
    else if (separated) break;
  }
  return best;
}

// Test the three actual movement inputs on the bump frame. A slight
// offset changes the outgoing speed, which decides if we can catch up.
function prepareBump(player, ball, opponent, input, advanceBall) {
  const { left, right } = player.bounds;
  let best = null;
  for (const direction of [0, -1, 1]) {
    const x = Math.max(left, Math.min(right, player.x + RUN_SPEED * direction));
    const vx = Math.trunc((ball.x - x) / 3);
    if (!vx || Math.abs(ball.x - x) > PLAYER_HALF_LENGTH) continue;
    const set = flight(ball);
    set.xVelocity = vx;
    set.yVelocity = -Math.max(15, Math.abs(ball.yVelocity));
    const plan = planDashCombo(
      Object.assign({}, player, { x }),
      set,
      opponent,
      advanceBall
    );
    if (plan && (!best || plan.score > best.score)) {
      best = plan;
      input.xDirection = direction;
      input.powerHit = input.yDirection = 0;
    }
  }
}

// During an aerial first touch, keep a direct winner. Otherwise try a
// short flat feed only when there is a confirmed follow-up above the net.
export function prepareFlatSet(player, ball, opponent, input, advanceBall) {
  if (ball.y > 140 || player.state !== PlayerState.JUMPING) return;
  const direct = bestFinish(player, ball, opponent, advanceBall);
  if (direct && direct.score > 0) return;
  const set = flight(ball);
  set.xVelocity = player.isPlayer2 ? -10 : 10;
  set.yVelocity = 0;
  set.isPowerHit = true;
  if (!planDashCombo(player, set, opponent, advanceBall)) return;
  input.xDirection = input.yDirection = 0;
  input.powerHit = 1;
}

function launch(input, dx, dy) {
  input.skillDirection = { xDirection: dx, yDirection: dy };
  input.skillHit = 1;
  input.powerHit = 0;
  input.yDirection = 0;
}

export function chooseCpuDash(player, ball, opponent, input, advanceBall) {
  if (player.dash && !player.dash.done) return;
  const plan = player.dashCombo;
  if (plan) {
    const point = plan.path[plan.index];
    // Another skill or an opponent may have changed the ball mid-combo.
    if (
      ball.x === point.x &&
      ball.y === point.y &&
      ball.xVelocity === point.xVelocity &&
      ball.yVelocity === point.yVelocity
    ) {
      input.powerHit = 0;
      input.yDirection = plan.index === plan.jump ? -1 : 0;
      input.xDirection = point.walk;
      if (plan.index++ === plan.launch) {
        player.dashCombo = null;
        // Recheck the opening if the defender moved during the setup.
        const finish = bestFinish(
          player,
          plan.path[plan.contact],
          opponent,
          advanceBall
        );
        if (worthChasing(player, finish, plan.dx !== 0))
          launch(input, plan.dx, plan.dy);
      }
      return;
    }
    player.dashCombo = null;
  }
  const forward = player.isPlayer2 ? -1 : 1;
  if (
    player.isCollisionWithBallHappened ||
    (ball.x - 216) * forward > 0 ||
    ball.yVelocity <= 0
  )
    return;
  const dx = ball.x - player.x;
  if (player.state === PlayerState.NORMAL) {
    // Set toward the net with the edge of the head instead of running
    // past the ball and sending it backwards.
    if (
      ball.y >= player.bounds.bottom - PLAYER_HALF_LENGTH &&
      Math.abs(dx) <= PLAYER_HALF_LENGTH + RUN_SPEED
    ) {
      prepareBump(player, ball, opponent, input, advanceBall);
      return;
    }
    // Keep a charge if a normal run can reach this ball. Commit only to
    // a dash that intersects the low ball.
    if ((ball.expectedLandingPointX - 216) * forward > 0 || ball.y < 95) return;
    const direction = Math.sign(ball.expectedLandingPointX - player.x);
    if (!direction) return;
    const motion = new DashMotion(player, direction, 0);
    const future = flight(ball);
    let saves = false;
    for (let i = 1; i <= 9; i++) {
      if (i > 1 && advanceBall(future)) {
        if (saves) launch(input, direction, 0);
        return;
      }
      if (future.y < player.bounds.bottom - PLAYER_HALF_LENGTH) continue;
      if (Math.abs(future.x - player.x) <= PLAYER_HALF_LENGTH + RUN_SPEED * i)
        return;
      if (i < motion.path.length && touchesBall(future, motion.path[i], true))
        saves = true;
    }
    return;
  }
  // An unplanned aerial intercept is only worth a charge for a fast
  // winner near the net, well beyond normal jumping reach.
  if (Math.abs(dx) < 76 || ball.y > 145 || (216 - ball.x) * forward > 60)
    return;
  const motion = new DashMotion(player, Math.sign(dx), 0);
  const future = flight(ball);
  for (let i = 1; i < motion.path.length; i++) {
    if (i > 1 && advanceBall(future)) break;
    if (!touchesBall(future, motion.path[i], true)) continue;
    const shot = bestFinish(player, future, opponent, advanceBall);
    if (worthChasing(player, shot, false)) launch(input, motion.dx, 0);
    break;
  }
}
