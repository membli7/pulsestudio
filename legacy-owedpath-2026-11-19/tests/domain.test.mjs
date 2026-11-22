import test from 'node:test';
import assert from 'node:assert/strict';
import { formatAmount, makeCase, stageFor, dateLabel } from '../src/lib/domain.js';

const validForm = () => ({
  employer: 'Private label', role: 'Seasonal worker', route: 'Country A → Country B', currency: 'kes', amount: '125000',
  workStart: '2026-02-01', workEnd: '2026-06-30', stage: 'organizing', nextStep: 'Check my own records', nextDue: '2026-11-30', privateNote: 'Private note',
});

test('case creation normalizes and keeps user-entered data in one dated record', () => {
  const record = makeCase(validForm());
  assert.equal(record.employer, 'Private label');
  assert.equal(record.currency, 'KES');
  assert.equal(record.amount, 125000);
  assert.equal(record.stage, 'organizing');
  assert.equal(record.workStart, '2026-02-01');
  assert.equal(record.events.length, 0);
  assert.equal(record.evidence.length, 0);
  assert.ok(record.id);
  assert.ok(record.createdAt);
});

test('case creation rejects an empty label, negative amount and invalid currency code', () => {
  assert.throws(() => makeCase({...validForm(), employer: '  '}), /employer name|private label/i);
  assert.throws(() => makeCase({...validForm(), amount: '-1'}), /0 or more/);
  assert.throws(() => makeCase({...validForm(), currency: 'US'}), /3-letter/);
});

test('unknown progress labels fail safely and missing amounts are not invented', () => {
  assert.equal(stageFor('unrecognized').id, 'organizing');
  assert.equal(formatAmount('', 'USD'), 'Not recorded');
  assert.equal(formatAmount(1200, ''), 'Not recorded');
});

test('date formatting handles absent or malformed values without throwing', () => {
  assert.equal(dateLabel(''), 'Not set');
  assert.equal(dateLabel('not-a-date'), 'Not set');
  assert.match(dateLabel('2026-10-05'), /2026/);
});
