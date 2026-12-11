import assert from "node:assert/strict";
import { test } from "node:test";
import { LearningStore } from "../src/learning/store.js";

function library() {
  let data = {};
  return new LearningStore({
    get: async () => structuredClone(data),
    set: async incoming => { data = structuredClone(incoming); },
  }, true);
}

const base = {text:"harbor",context:"The ferry entered the harbor.",url:"https://example.org/old",title:"Old",kind:"词汇",translation:"港口"};
const arrival = {...base, context:"They reached the harbor before sunset.",url:"https://example.org/new",translation:"n. 海港，港口"};
const today = +new Date(2026,11,11,14);

test("smart capture appends an overlapping gloss to a single sense and can split that exact source", async () => {
  const store = library();
  const {id} = await store.capture(base, today);
  const receipt = await store.capture({...arrival,smartMerge:true},today + 1);
  assert.deepEqual({state:receipt.state,id:receipt.id,autoMerged:receipt.autoMerged,translation:receipt.mergedTranslation},
    {state:"encounter",id,autoMerged:true,translation:"港口"});
  const split = await store.moveSource({id, context:arrival.context,url:arrival.url, newTranslation:"避难所", expectedAt:receipt.attachedAt},today+2);
  const rows = (await store.read()).records;
  assert.equal(rows.find(row=>row.id===id).encounters.length,0);
  assert.equal(rows.find(row=>row.id===split.targetId).context,arrival.context);
  assert.equal(rows.find(row=>row.id===split.targetId).translation,"避难所");
  assert.equal(rows.find(row=>row.id===id).translation,"港口");
});

test("smart capture leaves differing or ambiguous senses for the reader to choose", async () => {
  const store = library();
  await store.capture(base, today);
  assert.equal((await store.capture({...arrival,translation:"藏匿",smartMerge:true},today+1)).state,"choose");
  await store.capture({...arrival,translation:"藏匿",senseId:"new"},today+1);
  const result = await store.capture({...base,context:"Small boats filled the harbor.",translation:"港口", smartMerge:true},today+2);
  assert.equal(result.state,"choose");
  assert.equal(result.senses.length,2);
});

test("a standalone word has a valid context and can be collected", async () => {
  const store = library();
  const result = await store.capture({text:"rain",context:"rain",url:"",title:"剪贴板",kind:"词汇",translation:"雨",smartMerge:true}, today);
  assert.equal(result.state,"created");
  assert.equal((await store.read()).records[0].context,"rain");
});

test("a new source with no gloss attaches to the sole sense and can be split into a pending item", async () => {
  const store = library();
  const {id} = await store.capture(base, today);
  const receipt = await store.capture({...arrival,translation:"",deferMeaning:true,smartMerge:true},today+1);
  assert.equal(receipt.autoMerged,true);
  const source = {id,context:arrival.context,url:arrival.url,newTranslation:""};
  await assert.rejects(store.moveSource({...source,expectedAt:today},today+2),/出处已变动/);
  const split = await store.moveSource({...source,expectedAt:receipt.attachedAt},today+2);
  const rows = (await store.read()).records;
  assert.equal(rows.find(row=>row.id===split.targetId).pendingMeaning,true);
  assert.equal(rows.find(row=>row.id===id).encounters.length,0);
});

test("a delayed automatic meaning does not overwrite a manual edit or resolved pending item", async () => {
  const store = library();
  const {id} = await store.capture(base, today);
  const row = (await store.read()).records[0];
  await store.editMeaning({id,translation:"港埠"},today+1);
  assert.equal((await store.editMeaning({id,translation:"港湾",expected:JSON.stringify(row)},today+2)).state,"refresh-question");
  assert.equal((await store.read()).records[0].translation,"港埠");
  const pending = await store.capture({...arrival,translation:"",deferMeaning:true},today+3);
  await store.resolveMeaning({id:pending.id,translation:"港埠",senseId:id},today+4);
  await assert.rejects(store.resolveMeaning({id:pending.id,translation:"港湾",smartMerge:true},today+5),/待补释义已变更/);
});
