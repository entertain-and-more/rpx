import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isUpToDate, markDone } from './setup-state.mjs';

test('setup-state asks for a new build after sources change and for an install after dependencies change', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rpx-setup-'));
  const write = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  };
  try {
    write('package.json', '{}');
    write('src/a.ts', 'one');
    assert.equal(isUpToDate(root, 'install'), false);

    write('node_modules/x/index.js', '');
    write('dist/index.html', '');
    write('dist-server/server.mjs', '');
    assert.equal(isUpToDate(root, 'build'), false, 'outputs without a stamp may be outdated');
    markDone(root, 'install');
    markDone(root, 'build');
    assert.equal(isUpToDate(root, 'install'), true);
    assert.equal(isUpToDate(root, 'build'), true);

    const past = new Date(2020, 0, 1);
    write('src/a.ts', 'two');
    fs.utimesSync(path.join(root, 'src/a.ts'), past, past);
    assert.equal(isUpToDate(root, 'build'), false, 'content counts, not the file date');
    assert.equal(isUpToDate(root, 'install'), true);

    write('package.json', '{"dependencies":{}}');
    assert.equal(isUpToDate(root, 'install'), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
