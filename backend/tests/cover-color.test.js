import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Jimp } from 'jimp';
import { dominantColor } from '../src/services/coverColorService.js';

const solid = (w, h, color) => new Jimp({ width: w, height: h, color });

test('the plain spine takes the cover’s main colour', () => {
  const cover = solid(100, 150, 0x204080ff);
  cover.composite(solid(100, 30, 0xc0a040ff), 0, 0);
  assert.equal(dominantColor(cover), '#204080');
});

test('a white backdrop around a book picture is ignored', () => {
  const picture = solid(100, 150, 0xffffffff);
  picture.composite(solid(60, 110, 0x181818ff), 20, 20);
  assert.equal(dominantColor(picture), '#181818');
});

test('a mostly white cover stays white', () => {
  const cover = solid(100, 150, 0xfefefeff);
  cover.composite(solid(40, 20, 0xaa2020ff), 30, 60);
  assert.equal(dominantColor(cover), '#fefefe');
});
