import assert from "node:assert/strict";
import { test } from "node:test";
import { fillPendingMeanings } from "../desk/app/capture-meanings.ts";

test("batch fill tries local, translation and AI in order and keeps going after a failed provider", async () => {
  const calls = [], saved = [], progress = [];
  const result = await fillPendingMeanings(["harbor","unknown"], {
    offline: async name => { calls.push("offline:" + name); return name === "harbor" ? "港口" : ""; },
    translate: async name => { calls.push("translate:" + name); throw Error("unavailable"); },
    contextual: async name => { calls.push("context:" + name); return "未知词"; },
    save: async (name, meaning) => { saved.push([name, meaning]); return true; },
  }, new AbortController().signal, value => progress.push(value));
  assert.deepEqual(calls, ["offline:harbor","offline:unknown","translate:unknown","context:unknown"]);
  assert.deepEqual(saved, [["harbor","港口"],["unknown","未知词"]]);
  assert.deepEqual(result, {total:2, processed:2, filled:2, remaining:0, cancelled:false});
  assert.deepEqual(progress.map(state => state.processed), [1,2]);
});

test("cancelling a running lookup leaves the item pending and does not start the next provider or item", async () => {
  const controller = new AbortController(), calls = [];
  const result = await fillPendingMeanings(["one","two"], {
    offline: async item => { calls.push(item); controller.abort(); return "词义"; },
    translate: async () => { throw Error("called after cancel"); },
    save: async () => { assert.fail("should not write after cancel"); },
  }, controller.signal);
  assert.deepEqual(calls, ["one"]);
  assert.deepEqual(result, {total:2, processed:0, filled:0, remaining:2, cancelled:true});
});

test("an unmatched offline meaning permits a more contextual provider to resolve the pending item", async () => {
  const attempted = [];
  const result = await fillPendingMeanings(["bank"], {
    offline:async () => "银行",
    contextual:async () => "河岸",
    save:async (_, meaning) => { attempted.push(meaning); return meaning === "河岸"; },
  }, new AbortController().signal);
  assert.deepEqual(attempted,["银行","河岸"]);
  assert.equal(result.filled,1);
});
