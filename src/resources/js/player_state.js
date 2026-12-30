/** Numeric IDs also identify the original sprite groups in the atlas.
 * @enum {number}
 */
export const PlayerState = Object.freeze({
  NORMAL: 0,
  JUMPING: 1,
  POWER_HIT: 2,
  DIVING: 3,
  LYING_DOWN: 4,
  WON: 5,
  LOST: 6,
});

export const PLAYER_HALF_LENGTH = 32;
export const RUN_SPEED = 6;
export const JUMP_SPEED = -16;
const DASH_HALF_WIDTH = PLAYER_HALF_LENGTH + 8;

// Only the active dash extends the catch on either side of the sprite.
// Keep the vertical window and the player's movement bounds unchanged.
export function touchesBall(ball, position, dashing = Boolean(position.dash)) {
  return (
    Math.abs(ball.x - position.x) <=
      (dashing ? DASH_HALF_WIDTH : PLAYER_HALF_LENGTH) &&
    Math.abs(ball.y - position.y) <= PLAYER_HALF_LENGTH
  );
}
