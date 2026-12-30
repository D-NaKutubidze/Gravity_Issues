/** Slow computers: less detail instead of a slide show, and no panic because of a tab in the background. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../src/render/Pace.js';

const LEVELS = 2; // chosen: high. Below it: medium and low
/** `secs` seconds at `fps`. Returns the moment light mode began, or null. */
const run = (p, fps, secs) => { let lit = null; for (let t = 0; t < secs; t += 1 / fps) { p.step(1 / fps, LEVELS); if (p.lite && lit === null) lit = t; } return lit; };

test('detail: a slow computer gets light mode, down to one picture a second', () => {
  for (const [fps, within] of [[1, 3], [2, 2.6], [3, 2], [4, 3], [6, 3], [10, 4.5]]) { const p = new Pace(), t = run(p, fps, 10); assert.ok(t !== null && t <= within, `${fps} FPS: light mode after ${t} s`); assert.equal(p.scale, 0.5); assert.equal(p.lite, LEVELS); }
  const half = new Pace(); run(half, 25, 30); assert.equal(half.scale, 0.5); assert.ok(half.lite > 0, 'half the pixels did not help enough');
  const near = new Pace(); run(near, 40, 30); assert.equal(near.lite, 0, 'fewer pixels first, effects stay while it is playable');
  const low = new Pace(); for (let i = 0; i < 40; i++) low.step(1 / 3, 0); assert.equal(low.lite, 0, 'nothing below low'); assert.equal(low.scale, 0.5);
});

test('detail: hiccups, tabs in the background and new scenes are no reason', () => {
  const p = new Pace(); run(p, 60, 5);
  for (const gap of [0.3, 1, 8, 600]) { p.step(gap, LEVELS); run(p, 60, 2); } assert.deepEqual([p.scale, p.lite], [1, 0], 'single long frames');
  for (let i = 0; i < 20; i++) { p.step(0.4, LEVELS); p.step(0.3, LEVELS); run(p, 60, 1); } assert.deepEqual([p.scale, p.lite], [1, 0], 'two in a row, again and again');
  p.rest(1); for (let i = 0; i < 10; i++) p.step(0.09, LEVELS); run(p, 60, 3); assert.deepEqual([p.scale, p.lite], [1, 0], 'a scene that takes a moment to build');
  run(p, 144, 5); assert.deepEqual([p.scale, p.lite], [1, 0]);
});

test('detail: comes back once the computer can breathe, without flickering', () => {
  const p = new Pace(); run(p, 3, 4); assert.equal(p.lite, 2); run(p, 60, 200); assert.deepEqual([p.scale, p.lite], [1, 0]);
  let changes = 0, was = 0; for (let i = 0; i < 12; i++) { run(p, 3, 4); if (p.lite !== was) changes++; was = p.lite; run(p, 60, 120); if (p.lite !== was) changes++; was = p.lite; } assert.ok(changes <= 3, `${changes} changes in 24 swings`);
});
