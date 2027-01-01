import { addResult, validStats } from './match_stats.js';
import { validSaveId } from './save_id.js';

// PV1 fixes the KDF parameters and byte layout for portable, offline saves.
const KEY = 'pv-offline-profiles';
const PREFIX = 'PV1-';
const MAX_CODE = 65536;
const encoder = new TextEncoder();

function validProfile(p) {
  return (
    p?.version === 1 &&
    typeof p.id === 'string' &&
    /^[a-f0-9]{32}$/.test(p.id) &&
    typeof p.name === 'string' &&
    p.name.length <= 16 &&
    p.name.trim() === p.name &&
    p.name.length > 0 &&
    !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(p.name) &&
    Number.isSafeInteger(p.updated) &&
    p.updated > 0 &&
    p.updated <= 8640000000000000 &&
    p.progress &&
    typeof p.progress === 'object' &&
    !Array.isArray(p.progress) &&
    validStats(p.progress.stats) &&
    ['character', 'skill'].every(
      (key) => typeof p[key] === 'string' && p[key].length <= 64
    )
  );
}

function passwordKey(password) {
  if (!globalThis.crypto?.subtle) throw Error('secure');
  if (typeof password !== 'string') return password;
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey', 'deriveBits']
  );
}

// Only retain this non-extractable key in memory for the current page.
export function backupKey(password) {
  if (typeof password !== 'string' || password.length < 8)
    throw Error('invalid');
  return passwordKey(password);
}

// A separate salt namespace keeps API authentication independent of the
// random 16-byte salt used for PV1 encryption. Never send the AES key.
export async function cloudCredential(password, id) {
  const salt = encoder.encode('pv-save-access-v1:' + id);
  const key = await passwordKey(password);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
    key,
    256
  );
  return Array.from(new Uint8Array(bits), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

async function deriveKey(password, salt) {
  const key = await passwordKey(password);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
    key,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function encodeBytes(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function exportCode(profile, password) {
  if (!globalThis.crypto?.subtle) throw Error('secure');
  if (
    !validProfile(profile) ||
    (typeof password === 'string' && password.length < 8)
  )
    throw Error('invalid');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(JSON.stringify(profile))
  );
  const bytes = new Uint8Array(28 + encrypted.byteLength);
  bytes.set(salt);
  bytes.set(iv, 16);
  bytes.set(new Uint8Array(encrypted), 28);
  if (PREFIX.length + 4 * Math.ceil(bytes.length / 3) > MAX_CODE)
    throw Error('tooLarge');
  return PREFIX + encodeBytes(bytes);
}

export async function importCode(input, password) {
  if (!globalThis.crypto?.subtle) throw Error('secure');
  const code = input.replace(/\s/g, '');
  if (code.length > MAX_CODE || !code.startsWith(PREFIX))
    throw Error('invalid');
  let profile;
  try {
    const encoded = code.slice(PREFIX.length);
    const raw = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    if (raw.length < 45) throw Error();
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    if (encodeBytes(bytes) !== encoded) throw Error();
    const key = await deriveKey(password, bytes.slice(0, 16));
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(16, 28) },
      key,
      bytes.slice(28)
    );
    profile = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw Error('invalid');
  }
  if (!validProfile(profile)) throw Error('invalid');
  return profile;
}

function randomId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

export function createProfile(name) {
  const profile = {
    version: 1,
    id: randomId(),
    name: name.trim(),
    updated: Date.now(),
    character: '',
    skill: '',
    progress: {},
  };
  if (!validProfile(profile)) throw Error('badName');
  return profile;
}

// Commit the roster and both seats together. Keep the last working snapshot
// if browser storage is unavailable, full, or has changed in another tab.
export class Profiles {
  constructor() {
    this.list = [];
    this.seats = [null, null];
    this.links = {};
    this.snapshot = null;
  }

  load() {
    const raw = localStorage.getItem(KEY);
    const {
      list,
      seats,
      links = {},
    } = raw === null ? { list: [], seats: [null, null] } : JSON.parse(raw);
    if (
      !Array.isArray(list) ||
      !list.every(validProfile) ||
      new Set(list.map((p) => p.id)).size !== list.length ||
      !Array.isArray(seats) ||
      seats.length !== 2 ||
      (seats[0] && seats[0] === seats[1]) ||
      !seats.every((id) => id === null || list.some((p) => p.id === id))
    )
      throw Error('storage');
    this.list = list;
    this.seats = seats;
    this.links = {};
    for (const { id } of list) {
      const link = links?.[id];
      if (
        link &&
        validSaveId(link.id) &&
        Number.isSafeInteger(link.revision) &&
        link.revision > 0 &&
        Number.isSafeInteger(link.savedAt) &&
        typeof link.origin === 'string'
      ) {
        this.links[id] = link;
      }
    }
    this.snapshot = raw;
  }

  save(list, seats, links = this.links) {
    if (localStorage.getItem(KEY) !== this.snapshot) throw Error('stale');
    const raw = JSON.stringify({ list, seats, links });
    localStorage.setItem(KEY, raw);
    this.snapshot = raw;
    this.list = list;
    this.seats = seats;
    this.links = links;
  }

  active(side) {
    return this.list.find((p) => p.id === this.seats[side]);
  }

  assign(side, profile, link) {
    const id = profile?.id ?? null;
    if (id && id === this.seats[1 - side]) throw Error('taken');
    const seats = [...this.seats];
    seats[side] = id;
    const list = this.list.filter((p) => p.id !== id);
    if (profile) list.push(profile);
    const links = { ...this.links };
    if (link) links[id] = link;
    else if (link === null) delete links[id];
    this.save(list, seats, links);
  }

  linkBackup(profile, link) {
    this.save(this.list, this.seats, { ...this.links, [profile.id]: link });
  }

  remove(side) {
    const seats = [...this.seats];
    const id = seats[side];
    seats[side] = null;
    const links = { ...this.links };
    delete links[id];
    this.save(
      this.list.filter((p) => p.id !== id),
      seats,
      links
    );
  }

  restore(choices, onlyChanged = false) {
    choices.forEach((choice, side) => {
      if (choice.cpu) return;
      const p = this.active(side);
      if (
        onlyChanged &&
        choice.profile?.id === p?.id &&
        choice.profile?.updated === p?.updated
      )
        return;
      choice.ready = false;
      choice.profile = p;
      choice.characterIndex = Math.max(
        0,
        choice.characters.findIndex((c) => c.id === p?.character)
      );
      choice.skillTurn = Math.max(
        0,
        choice.skills.findIndex((s) => s.id === p?.skill)
      );
    });
  }

  remember(choices) {
    const list = [...this.list];
    choices.forEach((choice, side) => {
      const p = this.active(side);
      if (!p || choice.cpu || p.id !== choice.profile?.id) return;
      list[list.indexOf(p)] = {
        ...p,
        character: choice.character.id,
        skill: choice.skill.id,
        updated: Date.now(),
      };
    });
    if (list.some((p, i) => p !== this.list[i])) this.save(list, this.seats);
  }

  finishMatch(match, scores, target) {
    if (!match.id) match.id = randomId();
    const results = match.results(scores, target, match.id, Date.now());
    const list = this.list.map((profile) => {
      const side = match.sides.findIndex((player) => player.id === profile.id);
      if (side === -1) return profile;
      return addResult(profile, results[side], match.sides[side].points);
    });
    const changed = list.filter((p, i) => p !== this.list[i]);
    if (changed.length) this.save(list, this.seats);
    return changed;
  }
}
