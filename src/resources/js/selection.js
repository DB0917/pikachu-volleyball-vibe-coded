import { PLAYER_FRAMES } from './assets_path.js';
import { SKILLS } from './skills.js';
export { SKILLS };

export const CHARACTERS = [
  {
    id: 'default',
    name: { zh: '預設', en: 'Default', ko: '기본' },
    frames: PLAYER_FRAMES,
  },
  {
    id: 'mint',
    name: { zh: '薄荷', en: 'Mint', ko: '민트' },
    frames: PLAYER_FRAMES,
    color: [72, 255, 212],
  },
  {
    id: 'sakura',
    name: { zh: '櫻花', en: 'Sakura', ko: '벚꽃' },
    frames: PLAYER_FRAMES,
    color: [255, 143, 188],
  },
  {
    id: 'frost',
    name: { zh: '霜雪', en: 'Frost', ko: '눈꽃' },
    frames: PLAYER_FRAMES,
    color: [227, 241, 255],
  },
];

export class PlayerSelection {
  constructor(cpu, characters = CHARACTERS, skills = SKILLS) {
    this.cpu = cpu;
    this.ready = cpu;
    this.editableCpu = false;
    this.characters = characters;
    this.skills = skills;
    this.characterIndex = 0;
    // Keep signed turns so the reel animates through the wrap in either direction.
    this.skillTurn = 0;
    this.lastX = this.lastY = 0;
  }

  enableCpuSkillSelection() {
    this.editableCpu = true;
    this.ready = false;
  }

  get character() {
    return this.characters[this.characterIndex];
  }

  get skill() {
    return this.skillAt(this.skillTurn);
  }

  skillAt(turn) {
    const count = this.skills.length;
    return this.skills[((turn % count) + count) % count];
  }

  // Direction changes move once per press. Power hit is already edge-triggered.
  update({ xDirection: x = 0, yDirection: y = 0, powerHit }) {
    if (this.cpu && !this.editableCpu) return false;
    const moveX = x && x !== this.lastX;
    const moveY = y && y !== this.lastY;
    this.lastX = x;
    this.lastY = y;
    if (powerHit) {
      this.ready = !this.ready;
      return true;
    }
    if (this.ready) return false;
    const count = this.characters.length;
    const skinChanged = !this.cpu && moveX && count > 1;
    const skillChanged = moveY && this.skills.length > 1;
    if (skinChanged) {
      this.characterIndex = (this.characterIndex + x + count) % count;
    }
    if (skillChanged) this.skillTurn += y;
    return Boolean(skinChanged || skillChanged);
  }

  apply(player) {
    player.character = this.character;
    player.skill = this.skill.create();
    player.skillId = this.skill.id;
  }
}
