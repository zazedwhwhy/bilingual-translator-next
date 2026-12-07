import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desktopStore } from "../desk/app/desktop-store.ts";
import { focusOf, planDay, planFolioDay, stageOf } from "../src/learning/course.js";
import { LearningStore } from "../src/learning/store.js";

const monday = +new Date(2026, 10, 23, 18);
const wednesday = +new Date(2026, 10, 25, 12);
const thursday = +new Date(2026, 10, 26);
const friday = +new Date(2026, 10, 27);
const plan = { text: "work out", context: "I hope the plan will work out.",
  url: "https://example.org/plans", title: "A new plan", kind: "表达", translation: "奏效" };
const gym = { ...plan, context: "I work out every morning.", url: "https://example.org/gym", translation: "锻炼" };

async function folder(t) {
  const dir = await mkdtemp(join(tmpdir(), "folio-web-review-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function attempt(row, outcome, answer = "") {
  const { context, url } = focusOf(row);
  return { id: row.id, due: row.due, stage: stageOf(row), context, url, outcome, answer };
}

test("a deferred excerpt stays out of lessons until the local day after its meaning is confirmed", async (t) => {
  const dir = await folder(t);
  const db = desktopStore(dir);
  const pending = await db.capture({ ...plan, translation: "", deferMeaning: true }, monday);
  assert.equal(pending.state, "pending");
  assert.equal((await db.read()).records[0].pendingMeaning, true);
  assert.equal(planDay((await db.read()).records, 5, wednesday).queue.length, 0);
  await desktopStore(dir).resolveMeaning({ id: pending.id, translation: plan.translation }, wednesday);
  const [row] = (await db.read()).records;
  assert.equal(row.translation, "奏效");
  assert.equal(row.context, plan.context);
  assert.equal(row.due, thursday);
  assert.deepEqual(planDay([row], 5, thursday - 1).queue, []);
  assert.equal(planDay([row], 5, thursday).queue[0].id, row.id);
});

test("different senses have independent progress, and adding a source preserves the chosen sense's schedule", async (t) => {
  const db = desktopStore(await folder(t));
  const first = await db.capture(plan, wednesday);
  const choices = await db.capture(gym, wednesday);
  assert.equal(choices.state, "choose");
  assert.equal(choices.senses[0].id, first.id);
  const second = await db.capture({ ...gym, senseId: "new" }, wednesday);
  assert.notEqual(first.id, second.id);
  assert.equal((await db.capture(gym, wednesday)).state, "duplicate");
  let [original] = (await db.read()).records;
  await db.lesson(attempt(original, "independent"), thursday + 18 * 3600000);
  const extra = { ...plan, context: "Do you think this will work out?", url: "https://example.org/extra" };
  assert.equal((await db.capture({ ...extra, senseId: first.id }, thursday)).state, "encounter");
  const [updated, other] = (await db.read()).records;
  assert.equal(updated.due, friday);
  assert.equal(stageOf(updated), "rebuild");
  assert.equal(updated.encounters[0].context, extra.context);
  assert.equal(focusOf(updated).context, plan.context, "adding a source must keep the current question answerable");
  assert.equal(other.due, thursday);
  assert.equal(stageOf(other), "recall");
  await db.lesson(attempt(updated, "forgot"), friday + 19 * 3600000);
  [original] = (await db.read()).records;
  assert.equal(stageOf(original), "rebuild");
  assert.equal(original.due, +new Date(2026, 10, 28));
});

test("opening a mixed legacy record backs up the original bytes and retains its ambiguous history for review", async (t) => {
  const dir = await folder(t);
  let saved = {};
  const old = new LearningStore({ get: async () => saved, set: async (state) => { saved = state; } });
  await old.capture(plan);
  const [row] = (await old.read()).records;
  await old.lesson(attempt(row, "independent"), row.due);
  await old.capture(gym);
  const original = JSON.stringify(await old.read(), null, 2);
  await writeFile(join(dir, "learning.json"), original);
  const upgraded = await desktopStore(dir).read();
  assert.equal(upgraded.version, 2);
  assert.equal(upgraded.records[0].course, undefined);
  assert.equal(upgraded.legacyRecords[0].encounters[0].translation, "锻炼");
  assert.equal(upgraded.legacyRecords[0].course.history[0].outcome, "independent");
  const backups = (await readdir(dir)).filter((filename) => filename !== "learning.json");
  assert.equal(backups.length, 1);
  assert.equal(await readFile(join(dir, backups[0]), "utf8"), original);
  assert.deepEqual(await desktopStore(dir).read(), upgraded);
});

test("the original browser extension can still read and import a second v1 record with a long expression ID", async () => {
  function legacy() {
    let saved = {};
    return new LearningStore({ get: async () => structuredClone(saved), set: async state => { saved = structuredClone(state); } });
  }
  const db = legacy();
  const sentence = "This is a long sentence that should remain readable in the original browser extension.";
  await db.capture(plan);
  await db.capture({ ...plan, text: sentence, context: sentence });
  const backup = await db.read();
  const restored = legacy();
  await restored.import(backup);
  assert.equal((await restored.read()).records[1].text, sentence);
});

test("source help waits until tomorrow, keeps the original exercise, and never rewrites the main schedule", async (t) => {
  const db = desktopStore(await folder(t));
  const {id} = await db.capture(plan,wednesday);
  const show = async () => (await db.read()).records[0];
  const initial = await show();
  await db.lesson(attempt(initial,"independent"),thursday);
  await db.lesson(attempt(await show(),"independent",plan.text),friday);
  const main = await show(), saturday = friday + 86400000;
  await db.replay({id,context:plan.context,url:plan.url,meaning:plan.translation,previous:null,mode:"spell",result:"help"},friday);
  assert.equal((await show()).due,main.due);
  assert.equal(stageOf(await show()),"apply");
  assert.equal(planFolioDay([await show()],5,friday).queue.length,0);
  const [planned] = planFolioDay([await show()],5,saturday).queue;
  assert.equal(planned.sourceSupplement.mode,"spell");
  assert.equal(planned.sourceSupplement.context,plan.context);
  await db.sourceLesson({id,...planned.sourceSupplement,meaning:plan.translation,result:"solo",answer:plan.text},saturday);
  assert.equal((await show()).due,main.due);
  assert.equal(stageOf(await show()),"apply");
  assert.equal(planFolioDay([await show()],5,saturday).finished.length,1);
});

test("an ambiguous backup waits for confirmation then adds the chosen source without replacing local progress", async(t) => {
  const db = desktopStore(await folder(t)), other = desktopStore(await folder(t));
  const {id} = await db.capture(plan,wednesday);
  await db.capture({...gym,senseId:"new"},wednesday);
  await other.capture({...plan,context:"I think that could work out too.",url:"https://example.org/missing",translation:"取得成功"},monday);
  const before = await db.read(), backup = await other.read();
  const preview = await db.importFolio(backup);
  assert.equal(preview.state,"choose");
  assert.equal(preview.conflicts[0].senses.length,2);
  assert.deepEqual(await db.read(),before);
  const result = await db.importFolio(backup,{[preview.conflicts[0].key]:id});
  assert.deepEqual([result.added,result.sources,result.confirmed],[0,1,1]);
  const [success, exercise] = (await db.read()).records;
  assert.equal(success.due,before.records[0].due);
  assert.equal(success.encounters[0].translation,plan.translation);
  assert.deepEqual(exercise,before.records[1]);
});

test("moving the only source pauses just the previous sense until another source is added", async (t) => {
  const db = desktopStore(await folder(t));
  const {id} = await db.capture(plan,wednesday);
  const gymSense = (await db.capture({...gym,senseId:"new"},wednesday)).id;
  await db.moveSource({id,targetId:gymSense,context:plan.context,url:plan.url});
  const [previous,target] = (await db.read()).records;
  assert.equal(previous.learning,false);
  assert.equal(previous.context,"");
  assert.equal(previous.due,thursday);
  assert.equal(previous.pastSources[0].context,plan.context);
  assert.equal(target.encounters[0].translation,gym.translation);
  await db.capture({...plan,senseId:id,context:"Things may work out next time.",url:"https://example.org/fresh"},friday);
  const [restored] = (await db.read()).records;
  assert.equal(restored.learning,true);
  assert.equal(restored.due,thursday);
});

test("upgrading a 0.6.5 library keeps its exact original bytes and existing stage and due date", async (t) => {
  const dir = await folder(t), db = desktopStore(dir);
  await db.capture(plan,wednesday);
  const [row] = (await db.read()).records;
  await db.lesson(attempt(row,"independent"),thursday);
  const old = await db.read();
  delete old.revision;
  const raw = JSON.stringify(old,null,2);
  await writeFile(join(dir,"learning.json"),raw);
  const upgraded = await desktopStore(dir).read();
  assert.equal(upgraded.revision,2);
  assert.deepEqual(upgraded.records,old.records);
  const backup = (await readdir(dir)).find(name => name.startsWith("learning-v2-"));
  assert.ok(backup);
  assert.equal(await readFile(join(dir,backup),"utf8"),raw);
});
