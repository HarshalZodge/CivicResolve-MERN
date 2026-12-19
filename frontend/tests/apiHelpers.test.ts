import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_NEXT_STATUSES,
  resolveApiBaseUrl,
  resolveAssetUrl,
  extractApiErrorMessage,
} from '../src/utils/apiHelpers.ts';

test('resolveApiBaseUrl trims trailing slashes and falls back cleanly', () => {
  assert.equal(
    resolveApiBaseUrl('http://localhost:8000/api///', 'http://localhost:5173'),
    'http://localhost:8000/api'
  );
  assert.equal(resolveApiBaseUrl('', 'http://localhost:5173/'), 'http://localhost:5173/api');
  assert.equal(resolveApiBaseUrl(undefined, undefined), 'http://localhost:8000/api');
});

test('resolveAssetUrl maps relative /uploads paths to the API origin', () => {
  assert.equal(
    resolveAssetUrl('/uploads/abc123.png', 'http://localhost:8000/api'),
    'http://localhost:8000/uploads/abc123.png'
  );
  assert.equal(
    resolveAssetUrl('uploads/abc123.jpg', 'http://localhost:8000/api'),
    'http://localhost:8000/uploads/abc123.jpg'
  );
  assert.equal(
    resolveAssetUrl('https://cdn.example.com/photo.png', 'http://localhost:8000/api'),
    'https://cdn.example.com/photo.png'
  );
  assert.equal(resolveAssetUrl(null, 'http://localhost:8000/api'), null);
});

test('extractApiErrorMessage prefers detail, then error, then fallback', () => {
  assert.equal(
    extractApiErrorMessage({ response: { data: { detail: 'Specific detail' } } }, 'Fallback'),
    'Specific detail'
  );
  assert.equal(
    extractApiErrorMessage({ response: { data: { error: 'Generic error' } } }, 'Fallback'),
    'Generic error'
  );
  assert.equal(extractApiErrorMessage(new Error('network'), 'Fallback'), 'Fallback');
});

test('ALLOWED_NEXT_STATUSES keeps resolved terminal and disallows regressing to new', () => {
  assert.deepEqual(
    ALLOWED_NEXT_STATUSES.resolved.map((o) => o.value),
    ['resolved']
  );
  assert.equal(
    ALLOWED_NEXT_STATUSES.assigned.some((o) => o.value === 'new'),
    false
  );
  assert.equal(
    ALLOWED_NEXT_STATUSES.in_progress.some((o) => o.value === 'resolved'),
    true
  );
  assert.equal(
    ALLOWED_NEXT_STATUSES.escalated.some((o) => o.value === 'resolved'),
    true
  );
});
