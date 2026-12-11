import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyCaptureText, captureShortcut, defaultCaptureShortcut } from "../desk/app/quick-capture.ts";

test("copied words and short phrases go straight to term lookup", () => {
  assert.deepEqual(classifyCaptureText("  take it easy "), {
    kind:"standalone", term:"take it easy", context:"take it easy",
  });
  assert.deepEqual(classifyCaptureText("harbor"), {kind:"standalone", term:"harbor", context:"harbor"});
  assert.deepEqual(classifyCaptureText("“harbor”"), {kind:"standalone", term:"harbor", context:"harbor"});
  assert.deepEqual(classifyCaptureText("B2 level"), {kind:"standalone", term:"B2 level", context:"B2 level"});
});

test("short sentences and mixed longer clipboard excerpts leave the target to the reader", () => {
  for (const context of ["It works", "The ferry stopped.", "先看这一句：The ferry will dock in the harbor."]) {
    const clip = classifyCaptureText(context);
    assert.equal(clip?.kind, "sentence");
    assert.equal(clip.context, context);
    assert.equal(clip.term, "");
  }
  for (const invalid of ["", "https://example.com/page", "/private/file", "1".repeat(2001)]) assert.equal(classifyCaptureText(invalid), null);
});

test("a configurable accelerator requires a command modifier and a supported key", () => {
  assert.equal(defaultCaptureShortcut, "CommandOrControl+Shift+D");
  assert.equal(captureShortcut(" ctrl + shift + d "), "Control+Shift+D");
  assert.equal(captureShortcut("CommandOrControl+Alt+F9"), "CommandOrControl+Alt+F9");
  for (const invalid of ["D", "Shift+D", "Control+Ctrl+D", "Control+Shift", "Control+unknown", null])
    assert.throws(() => captureShortcut(invalid), /快捷键/);
});
