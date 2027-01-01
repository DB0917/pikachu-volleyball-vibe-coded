const legacy = /^[a-f0-9]{24}$/;
const custom = /^(?=.*[\p{L}\p{N}])[\p{L}\p{N}_-]{2,20}$/u;

export function validSaveId(id) {
  return typeof id === 'string' && (legacy.test(id) || custom.test(id));
}

export function parseSaveId(input) {
  const id = input.trim().normalize('NFC');
  const compact = id.replace(/[-\s]/g, '').toLowerCase();
  if (legacy.test(compact)) return compact;
  if (!custom.test(id)) throw Error('saveId');
  return id;
}

export function displayId(id) {
  return legacy.test(id) ? id.match(/.{6}/g).join('-').toUpperCase() : id;
}

// Keep the existing Worker API and old backups. New names map to stable
// 12-byte keys, so the player's chosen name never appears in request URLs.
export async function storageId(id) {
  if (legacy.test(id)) return id;
  if (!globalThis.crypto?.subtle) throw Error('secure');
  const name = new TextEncoder().encode('pv-save-id-v1:' + id.toLowerCase());
  const hash = await crypto.subtle.digest('SHA-256', name);
  return Array.from(new Uint8Array(hash, 0, 12), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}
