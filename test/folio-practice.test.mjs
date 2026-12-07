import test from "node:test";
import assert from "node:assert/strict";
import { LearningStore } from "../src/learning/store.js";
import { deck, milestones, wordParts } from "../desk/app/practice.ts";

function library() {
  let state = {};
  return new LearningStore({
    get: async () => structuredClone(state),
    set: async update => { state = { ...state, ...structuredClone(update) }; }
  });
}

const word = { text: "reusable", kind: "词汇", context: "Bring a reusable bottle.",
  translation: "可重复使用的", url: "https://example.org/news", title: "Harbor news" };
const pair = {provider: "fluentread", value: "带上可重复使用的瓶子。"};

test("attached paragraph translation survives repeat capture, new source, backup and restore separately from the word gloss", async () => {
  const db = library();
  await db.capture(word);
  await db.capture({...word, pageTranslation:pair});
  await db.capture({...word, context:"A reusable cup is cheaper.", pageTranslation:{provider:"next",value:"可重复使用的杯子更便宜。"}});
  const restore = library();
  await restore.import(await db.read());
  const [card] = (await restore.read()).records;
  assert.deepEqual(card.pageTranslation, pair);
  assert.equal(card.translation, word.translation);
  assert.equal(card.encounters.length, 1);
  assert.equal(card.encounters[0].pageTranslation.provider, "next");
  await assert.rejects(async () => db.capture({...word, pageTranslation:{value:"only"}}), /插件译文/);
});
test("memo edits persist independently of reviews, and a bad sketch never overwrites an existing note", async () => {
  const db = library();
  await db.capture(word);
  await db.saveMemo("reusable", {scene:"我的水瓶",sketch:"0,0 18,21|1,5 3,20"});
  await db.saveMemo("reusable", {sentence:"I bring a reusable bottle to class."});
  await assert.rejects(async () => db.saveMemo("reusable",{sketch:"380,0"}),/笔迹/);
  const restore = library();
  await restore.import(await db.read());
  const [row] = (await restore.read()).records;
  assert.equal(row.memo.scene,"我的水瓶");
  assert.equal(row.step,0);
  assert.deepEqual(milestones([row]).map(m=>m[1]), [1,0,0,0,1]);
  await restore.review(row.id,"remember");
  assert.deepEqual(milestones((await restore.read()).records).map(m=>m[1]), [1,1,0,0,1]);
});
test("optional self-assessed level and legacy decks", async () => {
  const db = library();
  await db.configure({level:"B2",chosenLevel:true});
  assert.equal((await db.read()).preferences.chosenLevel,true);
  await db.configure({chosenLevel:false});
  assert.equal((await db.read()).preferences.chosenLevel,undefined);
  await assert.rejects(db.configure({level:"invalid"}));
  assert.equal(deck({text:"once in a while"}),"patterns");
  assert.equal(deck(word),"words");
  assert.match(wordParts("Reusable"),/reuse/);
  assert.equal(wordParts("corner"),undefined);
});
