// Tests for the file viewer zoom range (Goal 1.8). viewer.mjs only touches the DOM inside
// openViewer(), so clampZoom can be imported and tested in Node.
import test from "node:test";
import assert from "node:assert/strict";
import { clampZoom, MIN, MAX, STEP } from "../viewer.mjs";

test("zoom limits are 50%..400% with 25% steps", () => {
  assert.equal(MIN, 50);
  assert.equal(MAX, 400);
  assert.equal(STEP, 25);
});

test("clampZoom keeps zoom between 50% and 400%", () => {
  assert.equal(clampZoom(100), 100);
  assert.equal(clampZoom(50), 50);
  assert.equal(clampZoom(400), 400);
  assert.equal(clampZoom(25), 50, "zooming out below 50% stops at 50%");
  assert.equal(clampZoom(0), 50);
  assert.equal(clampZoom(425), 400, "zooming in above 400% stops at 400%");
  assert.equal(clampZoom(800), 400);
});

test("pressing - from 100% reaches 50% and stops there", () => {
  let z = 100;
  for (let i = 0; i < 10; i++) z = clampZoom(z - STEP);
  assert.equal(z, 50);
});

test("pressing + from 100% reaches 400% and stops there", () => {
  let z = 100;
  for (let i = 0; i < 20; i++) z = clampZoom(z + STEP);
  assert.equal(z, 400);
});
