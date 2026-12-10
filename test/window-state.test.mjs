import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { anchorNearPoint, clampBoundsToWorkArea, loadWindowState, saveWindowState } from "../desk/app/window-state.ts";

const workArea = { x: -1440, y: 24, width: 1440, height: 860 };

test("a dragged note stays inside the work area of a display left of the primary one", () => {
  assert.deepEqual(
    clampBoundsToWorkArea({ x: -50, y: -12, width: 376, height: 258 }, workArea),
    { x: -376, y: 24, width: 376, height: 258 },
  );
});

test("a lesson stays next to the compact note and fits on a smaller display", () => {
  assert.deepEqual(
    anchorNearPoint({ x: -600, y: 750 }, { width: 454, height: 554 }, workArea),
    { x: -1054, y: 196, width: 454, height: 554 },
  );
  assert.deepEqual(
    anchorNearPoint({ x: 1000, y: -400 }, { width: 454, height: 554 },
      { x: 800, y: -480, width: 430, height: 480 }),
    { x: 800, y: -480, width: 430, height: 480 },
  );
});

function stateFile(t) {
  const folder = mkdtempSync(join(tmpdir(), "folio-window-state-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return join(folder, "window-state.json");
}

test("window position loads without studio data and falls back for missing or corrupt state", t => {
  const file = stateFile(t);
  assert.equal(loadWindowState(file), null);
  for (const invalid of ["{oops", "null", '{"compactPos":{"x":"24","y":72}}', '{"compactPos":{"x":1e999,"y":72}}']) {
    writeFileSync(file, invalid);
    assert.equal(loadWindowState(file), null);
  }
  writeFileSync(file, '{"compactPos":{"x":-1220,"y":72}}');
  assert.deepEqual(loadWindowState(file), { x: -1220, y: 72 });
});

test("saving replaces the previous compact position without leaving a staging file", t => {
  const file = stateFile(t);
  saveWindowState(file, { x: 48, y: 96 });
  assert.deepEqual(loadWindowState(file), { x: 48, y: 96 });
  saveWindowState(file, { x: -824, y: 432 });
  assert.deepEqual(loadWindowState(file), { x: -824, y: 432 });
  assert.deepEqual(readdirSync(dirname(file)), ["window-state.json"]);
});
