import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateScore, isExpired } from '../src/scoring.js';

test('scores correct answers using total exam marks', () => {
  assert.deepEqual(calculateScore('30.00', '18.00', 2, 3), { score: 20, passed: true });
  assert.deepEqual(calculateScore('30.00', '18.00', 1, 3), { score: 10, passed: false });
});

test('rounds fractional marks to cents and handles unanswered exam', () => {
  assert.deepEqual(calculateScore('10.00', '3.33', 1, 3), { score: 3.33, passed: true });
  assert.deepEqual(calculateScore('10.00', '0', 0, 3), { score: 0, passed: true });
});

test('server expiry includes the deadline instant', () => {
  assert.equal(isExpired('2026-01-01T00:00:00.000Z', Date.parse('2025-12-31T23:59:59.999Z')), false);
  assert.equal(isExpired('2026-01-01T00:00:00.000Z', Date.parse('2026-01-01T00:00:00.000Z')), true);
});
