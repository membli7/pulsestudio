import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
import { createEnvelope, isEnvelope, openEnvelope, openEnvelopeWithKey, sealWithKey } from '../src/lib/crypto.js';

const privateText = 'private note value that must never be visible in the encrypted envelope';

test('AES-GCM envelope hides workspace text and opens only with the correct passphrase', async () => {
  const state = { version: 1, createdAt: '2026-11-07T00:00:00.000Z', sync: null, cases: [{ employer: 'fictional private label', privateNote: privateText, events: [], evidence: [] }] };
  const { envelope, key } = await createEnvelope(state, 'a-long-test-passphrase-that-is-not-real');
  assert.ok(isEnvelope(envelope));
  assert.equal(JSON.stringify(envelope).includes(privateText), false);
  assert.equal(JSON.stringify(envelope).includes('fictional private label'), false);
  const fromPhrase = await openEnvelope(envelope, 'a-long-test-passphrase-that-is-not-real');
  assert.equal(fromPhrase.state.cases[0].privateNote, privateText);
  assert.equal(fromPhrase.state.cases[0].employer, 'fictional private label');
  const fromKey = await openEnvelopeWithKey(envelope, key);
  assert.equal(fromKey.state.cases[0].privateNote, privateText);
});

test('wrong passphrase and modified authenticated ciphertext cannot be opened', async () => {
  const { envelope } = await createEnvelope({ version: 1, cases: [], sync: null }, 'a-long-test-passphrase-that-is-not-real');
  await assert.rejects(() => openEnvelope(envelope, 'a-different-long-passphrase'));
  const changed = { ...envelope, ciphertext: `${envelope.ciphertext.slice(0, 4) === 'AAAA' ? 'BBBB' : 'AAAA'}${envelope.ciphertext.slice(4)}` };
  await assert.rejects(() => openEnvelope(changed, 'a-long-test-passphrase-that-is-not-real'));
});

test('re-sealing makes a new nonce and preserves format', async () => {
  const { envelope, key } = await createEnvelope({ version: 1, cases: [], sync: null }, 'a-long-test-passphrase-that-is-not-real');
  const sealedAgain = await sealWithKey({ version: 1, cases: [], sync: null }, key, fromBase64(envelope.salt));
  assert.ok(isEnvelope(sealedAgain));
  assert.notEqual(sealedAgain.iv, envelope.iv);
  assert.notEqual(sealedAgain.ciphertext, envelope.ciphertext);
});

function fromBase64(value) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}
