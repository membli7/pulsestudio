import test from 'node:test';
import assert from 'node:assert/strict';
import { getInteractions, getMetric } from '../src/lib/format.js';

test('dashboard engagement calculation handles mixed metric types', () => {
  const postA = {
    id: 'post-1',
    metrics: [
      { type: 'reactions', value: 12 },
      { type: 'comments', value: 4 },
      { type: 'shares', value: 2 },
    ],
  };
  const postB = {
    id: 'post-2',
    metrics: [
      { type: 'reactions', value: 8 },
      { type: 'saves', value: 3 },
    ],
  };

  assert.equal(getInteractions(postA), 18);
  assert.equal(getInteractions(postB), 11);
  assert.equal(getMetric(postA, 'comments'), 4);
});
