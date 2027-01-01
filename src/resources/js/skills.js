export const SKILL_KEYS = [
  { label: 'X', codes: ['KeyX'] },
  { label: 'RSHIFT', codes: ['ShiftRight'] },
];

export const RED_SPIKE_SPEED = 1.5;
const RED_SPIKE_WINS = 2;
const REVERSAL_WINS = 2;
const REVERSAL_SECONDS = 10;
export const REVERSAL_DURATION = 1.72;
const DASH_WINS = 1;
const TIME_STOP_DURATION = 5;
const TIME_STOP_WINS = 3;
const SNIPER_WINS = 2;
const FISHING_WINS = 3;
const RED_SPIKE_SECONDS = 10;
const DASH_SECONDS = 5;
const DASH_CAPACITY = 3;
const TIME_STOP_SECONDS = 20;
const SNIPER_SECONDS = 10;
const FISHING_SECONDS = 15;
const SNIPER_SPEED = 36;
export function sniperVelocity(player, ball) {
  const dx = ball.x - player.x;
  const dy = ball.y - player.y;
  const distance = Math.hypot(dx, dy);
  if (!distance) return null;
  return {
    x: SNIPER_SPEED * (dx / distance),
    y: SNIPER_SPEED * (dy / distance),
    distance,
  };
}
const SNIPER_RECOIL = 12;
export const SNIPER_DRAW = 0.28;
const SNIPER_AIM_INTERVAL = 0.3;
export const SNIPER_AIM_TIME = 0.3;
export const SNIPER_RECOVERY = 0.32;

class CooldownSkill {
  constructor(requiredWins, cooldownSeconds) {
    this.requiredWins = requiredWins;
    this.cooldownSeconds = cooldownSeconds;
    this.wins = 0;
    this.secondsLeft = 0;
    this.freeUse = false;
    this.timeBased = false;
    this.uses = 0;
  }

  get remaining() {
    if (this.freeUse) return 0;
    return this.timeBased ? this.secondsLeft : this.requiredWins - this.wins;
  }

  recordWin() {
    if (this.freeUse || this.wins >= this.requiredWins) return false;
    this.wins++;
    return !this.timeBased && this.wins === this.requiredWins;
  }

  tick(seconds) {
    if (this.freeUse || !this.secondsLeft) return false;
    this.secondsLeft -= seconds;
    if (this.secondsLeft > 1e-9) return false;
    this.secondsLeft = 0;
    return this.timeBased;
  }

  spend() {
    if (this.freeUse) return;
    this.uses++;
    this.wins = 0;
    this.secondsLeft = this.cooldownSeconds;
  }
}

class RedSpike extends CooldownSkill {
  onPowerHit(ball) {
    ball.xVelocity *= RED_SPIKE_SPEED;
    ball.yVelocity *= RED_SPIKE_SPEED;
    ball.redTrail = true;
    this.spend();
  }
}

class Reversal extends CooldownSkill {
  startReversal(ball) {
    const { xVelocity: vx, yVelocity: vy } = ball;
    if (this.remaining || (!vx && !vy)) return null;
    this.spend();
    return { vx, vy, elapsed: 0 };
  }
}

class TimeStop extends CooldownSkill {
  startTimeStop(side, player) {
    if (this.remaining > 0) return null;
    this.spend();
    return {
      side,
      x: player.x,
      y: player.y,
      duration: TIME_STOP_DURATION,
      remaining: TIME_STOP_DURATION,
    };
  }
}

class FishingTnt extends CooldownSkill {
  hookBall(ball, cast, player) {
    if (this.remaining) return false;
    this.spend();
    cast.latch(ball, player);
    return true;
  }
}

class Sniper extends CooldownSkill {
  // Track the moving ball until the firing step. A shot has no travel delay.
  updateSniper(player, ball, input, seconds) {
    if (!player.sniper) {
      if (!input.skillHit || !input.skillHeld || this.remaining) return;
      player.sniper = { elapsed: 0, angle: null, beep: 0 };
      player.sound.sniperDraw = true;
    } else if (input.skillHeld || player.sniper.angle !== null) {
      player.sniper.elapsed += seconds;
    }
    const aim = player.sniper;
    if (aim.angle !== null) {
      if (aim.elapsed >= SNIPER_DRAW + SNIPER_RECOVERY) player.sniper = null;
      return;
    }
    const ready = aim.elapsed >= SNIPER_AIM_TIME - 1e-9;
    if (input.skillHeld) {
      // Start a new cadence at readiness so the high cue is immediate.
      const beep = ready
        ? Math.ceil(SNIPER_AIM_TIME / SNIPER_AIM_INTERVAL) +
          Math.floor(
            (aim.elapsed - SNIPER_AIM_TIME + 1e-9) / SNIPER_AIM_INTERVAL
          )
        : Math.floor((aim.elapsed + 1e-9) / SNIPER_AIM_INTERVAL);
      if (beep > aim.beep) {
        aim.beep = beep;
        player.sound.sniperAim = true;
      }
      return;
    }
    if (!ready || this.remaining) {
      player.sniper = null;
      return;
    }
    // On simultaneous shots the player on the ball's half fires first.
    // Cancel the other draw without spending its cooldown.
    if (ball.sniperShot) {
      player.sniper = null;
      return;
    }
    const velocity = sniperVelocity(player, ball);
    // At exact overlap the player has a normal contact but no aiming ray.
    if (!velocity) {
      player.sniper = null;
      return;
    }
    ball.xVelocity = velocity.x;
    ball.yVelocity = velocity.y;
    aim.angle = Math.atan2(velocity.y, velocity.x);
    aim.distance = velocity.distance;
    aim.elapsed = SNIPER_DRAW;
    this.spend();
    // Lock the ray before moving the shooter. The kick slides along the
    // court without changing the jump arc or crossing a wall or the net.
    const originX = player.x;
    const { left, right } = player.bounds;
    const kick = Math.round((SNIPER_RECOIL * velocity.x) / SNIPER_SPEED);
    player.x = Math.max(left, Math.min(right, originX - kick));
    ball.sniperShot = {
      side: Number(player.isPlayer2),
      originX,
      color: player.character && player.character.color,
    };
    ball.sniperFlight = true;
    ball.redTrail = false;
    ball.isPowerHit = ball.powerHitThisFrame = true;
    ball.sound.powerHit = false;
    ball.punchEffectRadius = 0;
    ball.previousX = ball.previousPreviousX = ball.x;
    ball.previousY = ball.previousPreviousY = ball.y;
  }
}

// Cumulative travel in court pixels. Keep the four-step timing.
const DASH_TRAVEL = [36, 68, 92, 109];

class Dash extends CooldownSkill {
  constructor() {
    super(DASH_WINS, DASH_SECONDS);
    this.capacity = DASH_CAPACITY;
    this.timedCharges = this.capacity;
  }

  get charges() {
    if (this.freeUse) return this.capacity;
    return this.timeBased ? this.timedCharges : this.wins;
  }

  get remaining() {
    return this.charges ? 0 : super.remaining;
  }

  recordWin() {
    if (this.freeUse || this.wins === this.capacity) return false;
    this.wins++;
    return !this.timeBased;
  }

  tick(seconds) {
    if (this.freeUse || this.timedCharges === this.capacity) return false;
    this.secondsLeft -= seconds;
    if (this.secondsLeft > 1e-9) return false;
    // Carry fractional ticks forward. Spending another charge never
    // restarts the current refill.
    while (this.secondsLeft <= 1e-9) {
      if (++this.timedCharges === this.capacity) {
        this.secondsLeft = 0;
        break;
      }
      this.secondsLeft += this.cooldownSeconds;
    }
    return this.timeBased;
  }

  spend() {
    if (this.freeUse || !this.charges) return;
    this.uses++;
    if (this.wins) this.wins--;
    if (this.timedCharges === this.capacity)
      this.secondsLeft = this.cooldownSeconds;
    if (this.timedCharges) this.timedCharges--;
  }

  startDash(player, direction) {
    // Down (including 1P's F) wins. Up + horizontal still jumps while dashing.
    const dy =
      direction.yDirection === 1
        ? 1
        : direction.xDirection
        ? 0
        : direction.yDirection;
    const dx = dy ? 0 : direction.xDirection;
    if ((!dx && !dy) || this.remaining > 0) return null;
    const motion = new DashMotion(player, dx, dy);
    if (motion.done) return null;
    this.spend();
    return motion;
  }
}

export class DashMotion {
  constructor(player, dx, dy) {
    const { left, right, top, bottom } = player.bounds;
    this.dx = dx;
    this.dy = dy;
    this.startedOnGround = player.y === bottom;
    this.path = [{ x: player.x, y: player.y }];
    this.step = 0;
    // Stop at the first boundary without adding stationary frames.
    for (const distance of DASH_TRAVEL) {
      const x = Math.max(left, Math.min(right, player.x + dx * distance));
      const y = Math.max(top, Math.min(bottom, player.y + dy * distance));
      const last = this.path[this.path.length - 1];
      if (x === last.x && y === last.y) break;
      this.path.push({ x, y });
    }
  }

  get done() {
    return this.step === this.path.length - 1;
  }

  advance(player) {
    const target = this.path[++this.step];
    player.x = target.x;
    // Keep the actual jump arc in the path sampled by the afterimages.
    if (this.dy) player.y = target.y;
    else target.y = player.y;
  }

  progress(fraction) {
    return (this.step - 1 + fraction) / (this.path.length - 1);
  }
}

export const SKILLS = [
  {
    id: 'none',
    name: { zh: '無', en: 'None', ko: '없음' },
    create: () => ({}),
  },
  {
    id: 'red-spike',
    name: { zh: '赤焰殺球', en: 'Red Spike', ko: '레드 스파이크' },
    trigger: { zh: '空中', en: 'Air', ko: '공중' },
    requiredWins: RED_SPIKE_WINS,
    cooldownSeconds: RED_SPIKE_SECONDS,
    create: () => new RedSpike(RED_SPIKE_WINS, RED_SPIKE_SECONDS),
  },
  {
    id: 'time-stop',
    name: { zh: '世界・時停', en: 'Time Stop', ko: '시간 정지' },
    trigger: { zh: '按', en: 'Press', ko: '키' },
    requiredWins: TIME_STOP_WINS,
    cooldownSeconds: TIME_STOP_SECONDS,
    create: () => new TimeStop(TIME_STOP_WINS, TIME_STOP_SECONDS),
  },
  {
    id: 'sniper',
    name: { zh: '狙擊手', en: 'Sniper', ko: '스나이퍼' },
    trigger: { zh: '按住', en: 'Hold', ko: '길게' },
    requiredWins: SNIPER_WINS,
    cooldownSeconds: SNIPER_SECONDS,
    create: () => new Sniper(SNIPER_WINS, SNIPER_SECONDS),
  },
  {
    id: 'fishing-tnt',
    name: { zh: '釣竿・TNT', en: 'Rod & TNT', ko: '낚싯대·TNT' },
    trigger: { zh: '按', en: 'Press', ko: '키' },
    requiredWins: FISHING_WINS,
    cooldownSeconds: FISHING_SECONDS,
    create: () => new FishingTnt(FISHING_WINS, FISHING_SECONDS),
  },
  {
    id: 'reversal',
    name: { zh: '逆轉向量', en: 'Reversal', ko: '벡터 반전' },
    trigger: { zh: '按', en: 'Press', ko: '키' },
    requiredWins: REVERSAL_WINS,
    cooldownSeconds: REVERSAL_SECONDS,
    create: () => new Reversal(REVERSAL_WINS, REVERSAL_SECONDS),
  },
  {
    id: 'dash',
    name: { zh: '疾風衝刺', en: 'Dash', ko: '질풍 대시' },
    trigger: { zh: '←↑↓→+', en: '←↑↓→+', ko: '←↑↓→+' },
    requiredWins: DASH_WINS,
    cooldownSeconds: DASH_SECONDS,
    capacity: DASH_CAPACITY,
    create: () => new Dash(),
  },
];
