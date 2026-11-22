import test from 'node:test';
import assert from 'node:assert/strict';
import { getInteractions, getMetric } from '../src/lib/format.js';

test('unreported interactions remain unavailable instead of becoming a fabricated zero', () => {
  assert.equal(getInteractions({ id: 'post-without-metrics' }), null);
  assert.equal(getMetric({ id: 'post-without-metrics' }, 'reactions'), null);
});

test('reported zero reactions remain a real zero and reported interactions are summed', () => {
  assert.equal(getInteractions({ metrics: [{ type: 'reactions', value: 0 }] }), 0);
  assert.equal(getInteractions({ metrics: [
    { type: 'reactions', value: 4 },
    { type: 'comments', value: 2 },
    { type: 'reposts', value: 1 },
    { type: 'saves', value: 3 },
  ] }), 10);
});
