'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const registerGameProgress = require(path.join(process.env.KIOSK_TEST_APP || path.resolve(__dirname, '..'), 'game-progress.cjs'));

function fakeIpc() {
  const handlers = new Map();
  const listeners = new Map();
  return {
    ipc: {
      handle: (channel, handler) => handlers.set(channel, handler),
      on: (channel, listener) => listeners.set(channel, listener),
    },
    read: mode => handlers.get('game-progress:read')(null, mode),
    save: (mode, state) => {
      const event = { returnValue: null };
      listeners.get('game-progress:save')(event, mode, state);
      return event.returnValue;
    },
    reset: () => handlers.get('game-progress:reset')(null),
  };
}

test('game progress saves per mode and reset clears files and cached state', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kiosk-progress-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const ipc = fakeIpc();
  const progress = registerGameProgress(ipc.ipc, folder);

  for (const mode of ['drawing', 'acting', 'music', 'photo', 'puzzle']) {
    assert.equal(ipc.save(mode, { version: 1, round: 7 }), true);
    assert.deepEqual(await ipc.read(mode), { version: 1, round: 7 });
    assert.ok(fs.existsSync(path.join(folder, mode + '.json')));
  }
  assert.equal(ipc.save('unknown', { version: 1 }), false);
  assert.equal(ipc.save('drawing', { version: 2 }), false);
  assert.equal(await ipc.read('unknown'), null);

  assert.equal(progress.reset(), true);
  for (const mode of ['drawing', 'acting', 'music', 'photo', 'puzzle']) {
    assert.equal(fs.existsSync(path.join(folder, mode + '.json')), false);
    assert.equal(await ipc.read(mode), null);
  }
  assert.equal(await ipc.reset(), true);
  assert.equal(ipc.save('music', { version: 1, round: 1 }), true);
  assert.deepEqual(await ipc.read('music'), { version: 1, round: 1 });
});
