import assert from 'node:assert/strict';
import test from 'node:test';
import { imageGestures } from '../lib/image-gestures';

const origin = { x: 100, y: 100 };

test('a mouse click toggles zoom but dragging back to the starting point does not', () => {
  const gesture = imageGestures();
  gesture.down(1, origin, 1, 0);
  assert.equal(gesture.up(1, origin, false, 120), true);
  gesture.down(1, origin, 2, 200);
  assert.equal(gesture.move(1, { x: 103, y: 100 }), undefined);
  assert.deepEqual(gesture.move(1, { x: 125, y: 90 }), { type: 'pan', x: -25, y: 10 });
  gesture.move(1, origin);
  assert.equal(gesture.up(1, origin, false, 320), false);
});

test('touch zoom requires two nearby taps close in time', () => {
  const gesture = imageGestures();
  const tap = (time: number, point = origin) => {
    gesture.down(1, point, 1, time);
    const toggle = gesture.up(1, point, true, time + 30);
    gesture.cancel(1); // The browser releases pointer capture after pointerup.
    return toggle;
  };
  assert.equal(tap(0), false);
  assert.equal(tap(500), false);
  assert.equal(tap(600, { x: 200, y: 100 }), false);
  assert.equal(tap(700, { x: 201, y: 100 }), true);
  assert.equal(tap(800), false);
});

test('pinching scales from initial distance and does not fire a tap on release', () => {
  const gesture = imageGestures();
  gesture.down(1, origin, 0.5, 0);
  gesture.down(2, { x: 200, y: 100 }, 0.5, 10);
  assert.deepEqual(gesture.move(2, { x: 300, y: 100 }), {
    type: 'pinch', scale: 1, center: { x: 150, y: 100 },
  });
  assert.deepEqual(gesture.move(2, { x: 150, y: 100 }), {
    type: 'pinch', scale: 0.25, center: { x: 150, y: 100 },
  });
  assert.equal(gesture.up(2, origin, true, 100), false);
  assert.equal(gesture.up(1, origin, true, 120), false);
  gesture.down(1, origin, 1, 160);
  assert.equal(gesture.up(1, origin, true, 170), false);
});

test('cancellation discards a pending tap and drag', () => {
  const gesture = imageGestures();
  gesture.down(1, origin, 1, 0);
  gesture.cancel(1);
  assert.equal(gesture.move(1, {x: 1, y: 1}), undefined);
  assert.equal(gesture.up(1, origin, false, 100), false);
});
