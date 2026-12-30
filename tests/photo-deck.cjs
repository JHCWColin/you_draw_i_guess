'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {test} = require('node:test');
const photoLibrary = require(path.join(process.env.KIOSK_TEST_APP || path.resolve(__dirname, '..'), 'photos.cjs'));

test('fixed slots, consent and changed photos', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kiosk-photos-'));
  t.after(() => fs.rmSync(folder, {recursive:true, force:true}));
  const library = photoLibrary(folder);
  const put = (name, data) => fs.writeFileSync(path.join(folder, name), data);
  const group = '甲+乙 (2).jpg';
  for (const name of [group, '丙.JPG', '大海主任.JPG', '大海主任+丙.JPG', '其他.jpg']) put(name, name);
  const {files} = await library.list();
  function entry(name, answer, x) {
    return {name, answer, stamp:files.find(f => f.name === name).stamp,
      region:{x, y:.4, w:.1, h:.1}, reveal:{x, y:.2, w:.4, h:.6}};
  }
  const deck = [entry(group, '乙', .55), entry('大海主任.JPG', '大海主任', .3),
    entry('丙.JPG', '丙', .1), entry(group, '甲', .05), entry('大海主任+丙.JPG', '大海主任', .1)];
  const invalid = {...entry('其他.jpg', '其他', .2), region:{x:.2, y:.2, w:.4, h:.6}};
  put('questions.json', JSON.stringify([...deck, invalid, deck[0]]));
  const slots = async () => (await library.list()).files.map(f => f.order);
  assert.deepEqual(await slots(), [0,1,2,3,4]);
  assert.deepEqual(await slots(), [0,1,2,3,4]);
  const expanded = (await library.list()).files;
  assert.deepEqual((await library.list()).files, expanded);
  for (const {region, reveal, order} of expanded) {
    const original = deck[order].region;
    const portrait = deck[order].reveal;
    assert.deepEqual(reveal, {x:0, y:0, w:1, h:1});
    assert.ok(region.w > original.w && region.h > original.h);
    assert.equal(region.x, portrait.x); // Original clue touches the left edge.
    assert.ok(Math.abs(region.y + region.h/2 - (original.y + original.h/2)) < 1e-9);
    assert.ok(region.x + region.w <= portrait.x + portrait.w);
    assert.ok(region.y + region.h <= portrait.y + portrait.h);
  }
  put('questions.json', JSON.stringify([
    entry('丙.JPG', '丙', .1),
    entry('大海主任.JPG', '大海主任', .3),
    entry('其他.jpg', '其他', .2),
  ]));
  put('不投屏.txt', '\uFEFF王连海\r\n');
  assert.deepEqual(await slots(), [0,2]);
  assert.deepEqual((await library.list()).files.map(file => file.order + 1), [1,3]);
  put('questions.json', JSON.stringify([...deck, invalid, deck[0]]));
  put('不投屏.txt', '\uFEFF# 跳过合照\r\n  乙 \r\n王连海\r\n');
  assert.deepEqual(await slots(), [2]);
  put('不投屏.txt', '');
  fs.unlinkSync(path.join(folder, group));
  put('丙.JPG', 'replaced');
  assert.deepEqual(await slots(), [1,4]);
  put('不投屏.txt', '大海主任');
  assert.deepEqual(await slots(), []);
  put('questions.json', '{');
  await assert.rejects(library.list(), SyntaxError);
});
