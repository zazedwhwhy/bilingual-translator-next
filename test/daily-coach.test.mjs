import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dailyCoach } from "../desk/app/daily-coach.ts";
import { desktopStore } from "../desk/app/desktop-store.ts";
import { focusOf, localDate, planDay, queueReason, weekProgress } from "../src/learning/course.js";
import { reminderStatus } from "../src/learning/reminder.js";

const day = 86400000;
const friday = +new Date(2026,10,20,19,30);
const original = {text:"reusable",context:"Bring a reusable bottle.",translation:"可重复使用的",url:"https://example.org/private",title:"Private page"};
async function folder(t) {
  const dir = await mkdtemp(join(tmpdir(),"folio-daily-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}
// Imported cards carry real timestamps and take the same path as existing libraries.
function reviewCard(word, outcome = "independent") {
  return {...original,text:word,id:word,context:"Bring a " + word + " bottle.",created:friday-2*day,due:friday,
    learning:true,step:1,remembered:1,forgotten:0,course:{stage:"rebuild",history:[{at:friday-day,stage:"recall",outcome}]}};
}
test("AI tasks refer to the saved sense, survive restart and validate feedback before it reaches the lesson",async t=>{
  const dir = await folder(t), card = reviewCard("reusable");
  const state = {preferences:{level:"A2",chosenLevel:true,focusGoal:"reading"},records:[card]};
  const connection = {provider:"openai",model:"test-model",secret:"test"};
  let current = connection, calls = 0, mode = "leak";
  const fetcher = async (_url,request) => {
    calls++;
    const input = JSON.parse(JSON.parse(request.body).messages[1].content);
    assert.doesNotMatch(JSON.stringify(input),/example\.org|Private page|test-model/);
    const task = {id:"t1",question:mode === "leak" ? "这里填reusable合适吗？" : "从瓶子的用途想起缺少的英文。",hint:"考虑这只瓶子还能用几次。",evidence:"bottle"};
    if (input.items) assert.equal(input.items[0].level,"A2");
    const reply = input.items ? {tasks:[task]} : {note:"用这个形容词描述杯子很合适。",writtenEvidence:"cup",sourceEvidence:"bottle",
      ...(mode === "graded" ? {verdict:"correct"} : {})};
    return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(reply)}}]});
  };
  const open = () => dailyCoach(dir,async()=>state,()=>current,fetcher,()=>friday);
  await assert.rejects(open().prepare(),/填空答案/);
  assert.equal((await open().preview()).task,undefined);
  mode = "valid";
  assert.equal((await open().prepare()).task.evidence,"bottle");
  current = null;
  assert.equal((await open().prepare()).missing,0);
  assert.equal(calls,2);
  card.context = "Bring a reusable cup.";
  assert.equal((await open().preview()).missing,1);
  await assert.rejects(open().prepare(),/密钥/);
  card.context = original.context; card.course.stage = "apply"; current = connection;
  const sample = {date:localDate(friday),id:card.id,due:card.due,answer:"My cup is reusable."};
  assert.equal((await open().feedback(sample)).writtenEvidence,"cup");
  await assert.rejects(open().feedback({...sample,answer:"My bag is reusable."}),/没有引用/);
  await assert.rejects(open().feedback({...sample,grade:true}),/判定/);
  mode = "graded";
  assert.equal((await open().feedback({...sample,grade:true})).verdict,"correct");
});

test("switching to AI keeps the unfinished local slot and generates only for the other remaining senses", async t => {
  const dir = await folder(t);
  const records = ["reusable", "refillable", "durable"].map(word => reviewCard(word));
  records[0].due -= 2 * day;
  records[1].due -= day;
  const state = {preferences:{level:"A2", dailyLoad:2}, records};
  const sent = [];
  const fetcher = async (_url, request) => {
    const {items} = JSON.parse(JSON.parse(request.body).messages[1].content);
    sent.push(items.map(item => item.term));
    const tasks = items.map(({id}) => ({id, question:"写出描述瓶子的英语。", hint:"留意瓶子的用途。", evidence:"bottle"}));
    return Response.json({choices:[{finish_reason:"stop", message:{content:JSON.stringify({tasks})}}]});
  };
  const connection = {provider:"openai", model:"test", secret:"test"};
  const coach = dailyCoach(dir, async () => state, () => connection, fetcher, () => friday);
  // A due sense opened earlier can be displaced by two more-overdue senses.
  const selected = {excludeId:"durable"};
  const preview = await coach.preview(selected);
  assert.equal(preview.remaining, 1);
  assert.equal(preview.missing, 1);
  assert.equal(preview.first.id, "reusable");
  const generated = await coach.prepare(selected);
  assert.equal(generated.missing, 0);
  assert.deepEqual(sent, [["reusable"]]);
  assert.equal((await coach.preview()).remaining, 2);
  state.records.push({...reviewCard("returnable"), course:undefined, remembered:0, step:0});
  assert.equal((await coach.preview(selected)).first.id, "returnable");
});

test("the due reminder, snooze and weekly challenge use saved attempts, including after a restart",async t=>{
  const dir = await folder(t), db = desktopStore(dir);
  const row = reviewCard("reusable");
  await db.import({version:1,records:[row]});
  const prefs = async()=> (await desktopStore(dir).read()).preferences;
  assert.equal(reminderStatus(await prefs(),true,friday-1000).next,friday);
  assert.match(queueReason([row],friday),/昨天练过的 1 条/);
  assert.equal(await db.reminder("announce",friday),true);
  assert.equal(await db.reminder("announce",friday),false);
  await db.reminder("snooze",friday);
  const later = friday+1800000;
  assert.equal(reminderStatus(await prefs(),true,friday+1).next,later);
  assert.equal(await db.reminder("announce",later),true);
  await db.reminder("mute",later);
  assert.equal(reminderStatus(await prefs(),true,later).active,false);
  assert.equal(reminderStatus(await prefs(),true,friday+day).ring,true);
  const [migrated] = (await db.read()).records;
  // The migrated sense keeps its original due date and now takes the reading path.
  await db.meaning({id:migrated.id,due:migrated.due,stage:"recall",...focusOf(migrated),
    mode:"fill",judgedBy:"local",result:"correct",assisted:false,answer:migrated.translation},later);
  const state = await db.read(), week = weekProgress(state.records,3,later);
  assert.deepEqual([week.count,week.recalled,week.transfers],[2,0,0]);
  state.records[0].encounters = [{context:"Old sentence",independent:true},{at:later,context:"Another new sentence",independent:true}];
  assert.equal(weekProgress(state.records,3,later).transfers,1);
  assert.equal(weekProgress(state.records,3,friday+3*day).count,0);
  assert.equal(await db.reminder("announce",later),false);
  const overdue = ["blue","red","green"].map(word=>reviewCard(word));
  const fresh = {...row,id:"new",course:undefined,remembered:0};
  const records = [...overdue,fresh], first = planDay(records,3,friday).queue;
  for (const c of first.slice(0,2)) c.course.history.push({at:friday,outcome:"independent",stage:"rebuild"});
  assert.equal(planDay(records,3,friday).queue[0].id,"new");
});
