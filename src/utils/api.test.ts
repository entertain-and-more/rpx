import test from 'node:test';
import assert from 'node:assert/strict';
import { clearGmToken, deviceBaseUrl, onGmTokenChange, setGmToken } from './api.ts';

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

test('links for other devices never point to this computer when a network address is known', () => {
  const local = { origin: 'http://127.0.0.1:3000', hostname: '127.0.0.1' };
  const lan = ['http://192.0.2.10:3000', 'http://198.51.100.5:3000'];
  assert.equal(deviceBaseUrl(local, lan), lan[0]);
  assert.equal(deviceBaseUrl(local, lan, lan[1]), lan[1]);
  assert.equal(deviceBaseUrl(local, lan, 'http://203.0.113.9:3000'), lan[0]);
  assert.equal(deviceBaseUrl(local, []), local.origin);
  const remote = { origin: 'http://192.0.2.10:3000', hostname: '192.0.2.10' };
  assert.equal(deviceBaseUrl(remote, lan.slice(1)), remote.origin);
});
