import test from 'node:test';
import assert from 'node:assert/strict';
import { clearGmToken, onGmTokenChange, setGmToken } from './api.ts';

test('onGmTokenChange fires on login and logout, not when the token stays the same', () => {
  clearGmToken();
  let calls = 0;
  const stop = onGmTokenChange(() => calls++);
  setGmToken('token-a');
  setGmToken(' token-a ');
  assert.equal(calls, 1);
  clearGmToken();
  assert.equal(calls, 2);
  stop();
  setGmToken('token-b');
  assert.equal(calls, 2);
  clearGmToken();
});
