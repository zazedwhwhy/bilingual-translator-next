import {test} from "node:test";
import assert from "node:assert/strict";
import {LearningStore} from "../src/learning/store.js";
import {focusOf, planDay, stageOf} from "../src/learning/course.js";

function library() {
  let data = {};
  return new LearningStore({get:async()=>structuredClone(data), set:async p=>Object.assign(data,structuredClone(p))});
}
const sample = {text:"reusable", context:"Bring a reusable bottle.", translation:"可重复使用的",
  title:"Trip", url:"https://example.org/trip", kind:"词汇"};
const day = 86400000;
function attempt(row, outcome, answer = "") {
  const {context,url} = focusOf(row);
  return {id:row.id,due:row.due,stage:stageOf(row),context,url,outcome,answer};
}
test("a saved expression follows recall, reconstruction, use and maintenance across days and restarts",async()=>{
  const db = library(); await db.capture(sample);
  const row = async()=> (await db.read()).records[0];
  const start = (await row()).due;
  const first = attempt(await row(),"independent");
  await db.lesson(first,start);
  await assert.rejects(db.lesson(first,start));
  assert.equal((await row()).due,start+day);
  await assert.rejects(db.lesson(attempt(await row(),"independent","wrong"),start+day));
  await db.lesson(attempt(await row(),"hint","reusable"),start+day);
  assert.equal(stageOf(await row()),"rebuild");
  await db.lesson(attempt(await row(),"independent","Reusable."),start+2*day);
  assert.equal(stageOf(await row()),"apply");
  await db.lesson(attempt(await row(),"independent","My bag is reusable."),start+5*day);
  const fresh = library(); await fresh.import(await db.read());
  const saved = (await fresh.read()).records[0];
  assert.deepEqual(saved.course,(await row()).course);
  assert.equal(stageOf(saved),"maintain");
  assert.equal(saved.memo.sentence,"My bag is reusable.");
  await db.capture({...sample,context:"This reusable cup is mine.",url:"https://example.org/cup",translation:"我认为是反复使用",independent:true});
  assert.equal(focusOf(await row()).context,sample.context);
  const due = (await row()).due;
  await db.lesson(attempt(await row(),"independent"),due);
  assert.equal((await row()).due,due+30*day);
  await db.capture({...sample,text:"Reusable",context:"Reusable code is valuable.",translation:"可复用的"});
  assert.equal(stageOf(await row()),"recall");
  assert.equal(focusOf(await row()).context,"Reusable code is valuable.");
});
test("today's quota, goal, rollover, and forgetting govern the next lesson",async()=>{
  const db = library();
  for (const text of ["one","two","three","four"]) await db.capture({...sample,text,context:"Say "+text+".",
    url:text === "one" ? "https://example.org/video#t=29" : sample.url});
  const now = Date.now(), read = async()=> (await db.read()).records;
  await db.configure({dailyLoad:3,focusGoal:"listening"});
  const plan = planDay(await read(),3,now,"listening");
  assert.equal(plan.queue[0].text,"one"); assert.equal(plan.queue.length,3);
  for (const row of plan.queue) await db.lesson(attempt(row,"forgot"),now);
  assert.equal(planDay(await read(),3,now).queue.length,0);
  await assert.rejects(db.lesson(attempt((await read()).find(r=>r.text==="four") || plan.queue[0],"independent"),now));
  const next = planDay(await read(),3,now+day);
  assert.equal(next.finished.length,0);
  assert.equal(next.queue.length,3);
  assert.equal(stageOf(next.queue[0]),"recall");
});
