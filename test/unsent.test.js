import test from 'node:test';
import assert from 'node:assert/strict';
import { keep, sent, recover } from '../web/unsent.js';

const box = new Map();
globalThis.localStorage = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) };

test('unsent writing survives a reload, and never writes over a change made elsewhere', async () => {
  const made = [], io = { createFile: async (name, json) => made.push([name, json]) };
  const meta = { name: 'List.workbench', md5Checksum: 'a' };
  keep('f', { n: 2 }, 'a');
  assert.deepEqual(await recover(io, 'f', meta, { n: 1 }), { json: { n: 2 }, mine: true });
  sent('f', { n: 2 }, 'b');
  assert.equal((await recover(io, 'f', meta, { n: 1 })).mine, false);
  keep('f', { n: 3 }, 'a');
  sent('f', { n: 2 }, 'b'); // an older save lands: the newer writing stays, now measured from it
  assert.equal((await recover(io, 'f', { ...meta, md5Checksum: 'b' }, { n: 2 })).mine, true);
  const got = await recover(io, 'f', { ...meta, md5Checksum: 'c' }, { n: 9 });
  assert.deepEqual([got.json, got.copied, made], [{ n: 9 }, 'List (unsent copy)', [['List (unsent copy).workbench', { n: 3 }]]]);
});
