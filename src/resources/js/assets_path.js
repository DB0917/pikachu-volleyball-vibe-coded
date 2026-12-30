/**
 * Manages the paths (file locations) of the game assets.
 */
'use strict';
import { PlayerState } from './player_state.js';

export const ASSETS_PATH = {
  SPRITE_SHEET: '../resources/assets/images/sprite_sheet.json',
  FISHING_ROD: '../resources/assets/images/fishing-rod.png',
  FISHING_TNT: '../resources/assets/images/fishing-tnt.png',
  TEXTURES: {},
  SOUNDS: {},
};

const TEXTURES = ASSETS_PATH.TEXTURES;
TEXTURES.PIKACHU = (i, j) => `pikachu/pikachu_${i}_${j}.png`;
TEXTURES.BALL = (s) => `ball/ball_${s}.png`;
TEXTURES.NUMBER = (n) => `number/number_${n}.png`;

const pose = TEXTURES.PIKACHU;
function fivePoses(group) {
  return [0, 1, 2, 3, 4].map((frame) => pose(group, frame));
}

// Indexed by simulation state and frameNumber, independent of atlas order.
export const PLAYER_FRAMES = {
  [PlayerState.NORMAL]: fivePoses(0),
  [PlayerState.JUMPING]: fivePoses(1),
  [PlayerState.POWER_HIT]: fivePoses(2),
  // During a final-point dive, processGameEndFrameFor can advance into the
  // next poses before landing. Preserve the original flattened sprite order.
  [PlayerState.DIVING]: [pose(3, 0), pose(3, 1), pose(4, 0), pose(5, 0)],
  [PlayerState.LYING_DOWN]: [pose(4, 0), pose(5, 0)],
  [PlayerState.WON]: fivePoses(5),
  [PlayerState.LOST]: fivePoses(6),
};

TEXTURES.SKY_BLUE = 'objects/sky_blue.png';
TEXTURES.MOUNTAIN = 'objects/mountain.png';
TEXTURES.GROUND_RED = 'objects/ground_red.png';
TEXTURES.GROUND_LINE = 'objects/ground_line.png';
TEXTURES.GROUND_LINE_LEFT_MOST = 'objects/ground_line_leftmost.png';
TEXTURES.GROUND_LINE_RIGHT_MOST = 'objects/ground_line_rightmost.png';
TEXTURES.GROUND_YELLOW = 'objects/ground_yellow.png';
TEXTURES.NET_PILLAR_TOP = 'objects/net_pillar_top.png';
TEXTURES.NET_PILLAR = 'objects/net_pillar.png';
TEXTURES.SHADOW = 'objects/shadow.png';
TEXTURES.BALL_HYPER = 'ball/ball_hyper.png';
TEXTURES.BALL_TRAIL = 'ball/ball_trail.png';
TEXTURES.BALL_PUNCH = 'ball/ball_punch.png';
TEXTURES.CLOUD = 'objects/cloud.png';
TEXTURES.WAVE = 'objects/wave.png';
TEXTURES.BLACK = 'objects/black.png';

TEXTURES.SACHISOFT = 'messages/common/sachisoft.png';
TEXTURES.READY = 'messages/common/ready.png';
TEXTURES.GAME_END = 'messages/common/game_end.png';

TEXTURES.MARK = 'messages/ja/mark.png';
TEXTURES.POKEMON = 'messages/ja/pokemon.png';
TEXTURES.PIKACHU_VOLLEYBALL = 'messages/ja/pikachu_volleyball.png';
TEXTURES.FIGHT = 'messages/ja/fight.png';
TEXTURES.WITH_COMPUTER = 'messages/ja/with_computer.png';
TEXTURES.WITH_FRIEND = 'messages/ja/with_friend.png';
TEXTURES.GAME_START = 'messages/ja/game_start.png';

TEXTURES.SITTING_PIKACHU = 'sitting_pikachu.png';

const SOUNDS = ASSETS_PATH.SOUNDS;
SOUNDS.BGM = '../resources/assets/sounds/bgm.mp3';
SOUNDS.PIPIKACHU = '../resources/assets/sounds/WAVE140_1.wav';
SOUNDS.DASH = '../resources/assets/sounds/dash.wav';
SOUNDS.SNIPER = '../resources/assets/sounds/sniper-shot.wav';
SOUNDS.SNIPER_DRAW = '../resources/assets/sounds/sniper-draw.mp3';
SOUNDS.FISHING_CAST = '../resources/assets/sounds/fishing-cast.wav';
SOUNDS.FISHING_REEL = '../resources/assets/sounds/fishing-reel.wav';
SOUNDS.FISHING_FUSE = '../resources/assets/sounds/fishing-fuse.wav';
SOUNDS.FISHING_BLAST = '../resources/assets/sounds/fishing-blast.wav';
SOUNDS.SNIPER_AIM = '../resources/assets/sounds/sniper-aim.wav';
SOUNDS.FIRE = '../resources/assets/sounds/fire-spike.wav';
SOUNDS.FIRE_LANDING = '../resources/assets/sounds/fire-landing.wav';
SOUNDS.READY = '../resources/assets/sounds/skill-ready.wav';
SOUNDS.STOP_TIME = '../resources/assets/sounds/time-stop.mp3';
SOUNDS.TIME_TICK = '../resources/assets/sounds/time-tick.wav';
SOUNDS.TIME_TOCK = '../resources/assets/sounds/time-tock.wav';
SOUNDS.RESUME_TIME = '../resources/assets/sounds/time-resume.wav';
SOUNDS.REVERSAL_PULL = '../resources/assets/sounds/reversal-pull.wav';
SOUNDS.REVERSAL_TURN = '../resources/assets/sounds/reversal-turn.wav';
SOUNDS.REVERSAL_LOCK = '../resources/assets/sounds/reversal-lock.wav';
SOUNDS.REVERSAL_LAUNCH = '../resources/assets/sounds/reversal-launch.wav';
SOUNDS.CHU = '../resources/assets/sounds/WAVE142_1.wav';
SOUNDS.PI = '../resources/assets/sounds/WAVE143_1.wav';
SOUNDS.PIKACHU = '../resources/assets/sounds/WAVE144_1.wav';
SOUNDS.POWERHIT = '../resources/assets/sounds/spike.wav';
SOUNDS.BALLTOUCHESGROUND = '../resources/assets/sounds/WAVE146_1.wav';
