import assert from "node:assert/strict";
import {test} from "node:test";
import {LearningStore} from "../src/learning/store.js";

function library() {
  let data = {};
  return new LearningStore({get:async()=>data,set:async next=>{data=structuredClone(next);}},true);
}

test("the default review mode is choice with speech on and auto-advance off", async () => {
  const db = library();
  const prefs = (await db.read()).preferences;
  assert.deepEqual([prefs.meaningMode,prefs.autoSpeak,prefs.autoAdvance],["choice",true,false]);
});

test("review preferences round-trip all three modes, larger groups and voice settings", async () => {
  const db = library();
  for (const dailyLoad of [3,5,8,10,15,20]) {
    for (const meaningMode of ["choice","flashcard","fill"]) {
      await db.configure({dailyLoad,meaningMode,autoSpeak:false,autoAdvance:true});
      const prefs = (await db.read()).preferences;
      assert.deepEqual([prefs.dailyLoad,prefs.meaningMode,prefs.autoSpeak,prefs.autoAdvance],[dailyLoad,meaningMode,false,true]);
    }
  }
  await assert.rejects(db.configure({dailyLoad:11}),/每日学习量/);
  await assert.rejects(db.configure({autoSpeak:"yes"}),/自动发音/);
});

test("mastery archives the sense immediately and undo restores its original due date", async () => {
  const db = library();
  const clip = {text:"harbor",context:"A ship came into the harbor.",url:"",title:"",translation:"港口"};
  const {id} = await db.capture(clip);
  const [before] = (await db.read()).records;
  const {token} = await db.masterReview({id});
  assert.equal((await db.read()).records[0].learning,false);
  await db.masterReview({id,token});
  assert.deepEqual((await db.read()).records[0],before);
  await assert.rejects(db.masterReview({id,token}),/已变更/);
});
