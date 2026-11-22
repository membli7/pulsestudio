const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ROUNDS = 310_000;

export function bytesToBase64(bytes) {
  let binary = '';
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const block = 0x8000;
  for (let offset = 0; offset < view.length; offset += block) {
    binary += String.fromCharCode(...view.subarray(offset, offset + block));
  }
  return btoa(binary);
}

export function base64ToBytes(value) {
  if (typeof value !== 'string' || value.length > 1_200_000) throw new Error('Encrypted file is invalid or too large.');
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function randomHex(byteCount = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteCount));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function deriveKey(passphrase, salt) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ROUNDS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function createEnvelope(value, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt);
  const envelope = await sealWithKey(value, key, salt);
  return { envelope, key };
}

export async function sealWithKey(value, key, salt) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const clear = encoder.encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, clear);
  return { version: 1, kdf: 'PBKDF2-SHA-256', iterations: ROUNDS, salt: bytesToBase64(salt), iv: bytesToBase64(iv), ciphertext: bytesToBase64(ciphertext) };
}

export async function openEnvelope(envelope, passphrase) {
  if (!isEnvelope(envelope)) throw new Error('This is not a valid OwedPath encrypted backup.');
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const key = await deriveKey(passphrase, salt);
  return openEnvelopeWithKey(envelope, key);
}

export async function openEnvelopeWithKey(envelope, key) {
  if (!isEnvelope(envelope)) throw new Error('This is not a valid OwedPath encrypted backup.');
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, ciphertext);
  const state = JSON.parse(decoder.decode(clear));
  if (!state || state.version !== 1 || !Array.isArray(state.cases)) throw new Error('The unlocked data has an unsupported format.');
  return { state, key, salt };
}

export function isEnvelope(value) {
  return Boolean(value && value.version === 1 && value.kdf === 'PBKDF2-SHA-256' && value.iterations === ROUNDS
    && typeof value.salt === 'string' && typeof value.iv === 'string' && typeof value.ciphertext === 'string');
}

export function downloadEncryptedBundle(envelope) {
  const body = JSON.stringify({ format: 'owedpath-encrypted-backup', version: 1, envelope }, null, 2);
  const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `owedpath-backup-${new Date().toISOString().slice(0, 10)}.owedpath`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function readBundleFile(file) {
  return file.text().then((text) => {
    if (text.length > 1_300_000) throw new Error('Backup file is too large to open in this browser.');
    const parsed = JSON.parse(text);
    const envelope = parsed?.format === 'owedpath-encrypted-backup' ? parsed.envelope : parsed;
    if (!isEnvelope(envelope)) throw new Error('This file is not a recognized OwedPath backup.');
    return envelope;
  });
}
