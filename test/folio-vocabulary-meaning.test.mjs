import assert from "node:assert/strict";
import test from "node:test";
import { afterLocalDays, focusOf, pendingFolioChecks, planFolioDay, stageOf } from "../src/learning/course.js";
import { LearningStore } from "../src/learning/store.js";
import { meaningChoices } from "../src/learning/recognition.js";
import * as draftLogic from "../desk/app/lesson-draft.ts";
import { dailyCoach } from "../desk/app/daily-coach.ts";

const monday = +new Date(2026, 10, 23, 17);
const tuesday = afterLocalDays(monday, 1) + 3600000;
const wednesday = afterLocalDays(tuesday, 1) + 3600000;
const quote = { text: "charge", context: "They charge ten dollars for breakfast.", translation: "收费",
  url: "https://example.org/food", title: "Breakfast", kind: "词汇" };

async function library() {
  let data = {};
  const db = new LearningStore({ get: async () => structuredClone(data), set: async next => { data = structuredClone(next); } }, true);
  const { id } = await db.capture(quote, monday);
  const row = async () => (await db.read()).records.find(card => card.id === id);
  return { db, id, row };
}

function attempt(row, result, extra = {}) {
  const {context, url, translation} = focusOf(row);
  return {id: row.id, due: row.due, stage: stageOf(row), context, url, translation,
    mode:"fill", answer:"收取费用", result, judgedBy:"ai", assisted:false, answerStamp:null, ...extra};
}

test("confirming an AI equivalence on a later day saves one result, advances, and adds a reusable answer together", async () => {
  const {db, row} = await library();
  const a = attempt(await row(), "correct", {answerChange:"ai-add"});
  assert.equal((await row()).course, undefined);
  await db.meaning(a, wednesday);
  const latest = await row();
  assert.equal(latest.due, afterLocalDays(wednesday, 3));
  assert.equal(latest.course.stage, "recall");
  assert.deepEqual(latest.course.history.map(e => [e.at, e.outcome, e.meaning.mode, e.meaning.answer, e.meaning.judgedBy]),
    [[wednesday, "independent", "fill", "收取费用", "ai"]]);
  assert.equal(latest.acceptedMeanings[0].text, "收取费用");
  await assert.rejects(db.meaning(a, wednesday));
  assert.equal((await row()).course.history.length, 1);
});

test("revocation during feedback forces a new manual decision and only explicit restore reenables the answer", async () => {
  const {db, id, row} = await library();
  await db.acceptedMeaning({id, action:"add", text:"收取费用"}, monday);
  const a = attempt(await row(), "correct", {judgedBy:"local", answerStamp:`active:${monday}`});
  await db.acceptedMeaning({id, action:"revoke", text:"收取费用"}, tuesday);
  assert.equal((await db.meaning(a, tuesday)).state, "check-answer");
  assert.equal((await row()).course, undefined);
  await db.meaning({...a, judgedBy:"manual", answerStamp:`revoked:${tuesday}`, answerChange:"manual-add"}, tuesday);
  assert.equal((await row()).acceptedMeanings[0].revokedAt, tuesday);
  await db.acceptedMeaning({id, action:"restore", text:"收取费用"}, tuesday);
  assert.equal((await row()).acceptedMeanings[0].revokedAt, undefined);
});

test("a reported question is excluded while its other sense keeps the original due date", async () => {
  const {db, id, row} = await library();
  const alternative = await db.capture({...quote, senseId:"new", context:"I charge the battery at night.", translation:"充电"}, monday);
  const original = await row();
  await db.meaning(attempt(original, "issue", {answerChange:"ai-add"}), tuesday);
  const state = await db.read();
  assert.deepEqual(planFolioDay(state.records, 5, tuesday).queue.map(c => c.id), [alternative.id]);
  assert.equal((await row()).course, undefined);
  assert.equal((await row()).acceptedMeanings, undefined);
  await db.resolveMeaningIssue({id, context:quote.context, url:quote.url});
  assert.equal((await row()).due, original.due);
  assert.equal(planFolioDay((await db.read()).records, 5, tuesday).queue.length, 2);
});

test("recognition correction preserves tomorrow's due date and the first attempt", async () => {
  const {db, row} = await library();
  const original = await row();
  await db.meaning(attempt(original,"wrong", {judgedBy:"manual", answer:"指控"}), tuesday);
  const missed = await row();
  await db.meaning(attempt(missed,"correct", {judgedBy:"local", answer:"收费", retryAt:tuesday}), tuesday + 1);
  const latest = await row();
  assert.equal(latest.due, afterLocalDays(tuesday,1));
  assert.equal(latest.course.history.length, 1);
  assert.equal(latest.course.history[0].meaning.answer, "指控");
  assert.equal(latest.course.history[0].correction.result, "corrected");
});

test("four choices use confirmed same-word senses and a clearly distinct part of speech", () => {
  const row = {...quote, id:"current", translation:"v. 收费", acceptedMeanings:[{text:"收取费用"}]};
  const candidate = (id, text, translation) => ({id, text, translation});
  const cards = [row, candidate("synonym","charge","收取费用"), candidate("power","charge","充电"),
    candidate("accuse","charge","指控"), candidate("noun","rain","n. 雨"), candidate("near","bill","v. 开账单")];
  assert.deepEqual(new Set(meaningChoices(row,row.translation,cards)), new Set(["v. 收费","充电","指控","n. 雨"]));
  assert.deepEqual(meaningChoices(row,row.translation,cards.filter(c=>c.id!=="noun")), []);
});

test("same question restores feedback despite switching study entrance and invalidates feedback when the reference changes", async () => {
  const {row} = await library();
  const card = await row(), state = {drafts:{}};
  const question = draftLogic.lessonQuestion(card,{level:"A2",goal:"reading"});
  const draft = {answer:"收取费用",assisted:true,hintShown:true,phase:"answer",variant:false,
    recognition:{mode:"fill", phase:"feedback", result:"correct", judgedBy:"ai", answerChange:"suppress"}};
  draftLogic.saveLessonDraft(state,"2026-11-24",question,draft);
  const reopened = draftLogic.lessonQuestion(card,{level:"B1",goal:"mixed"}, {question:"含义是什么？", hint:"线索", evidence:"breakfast"});
  assert.deepEqual(draftLogic.restoreLesson(state,reopened),draft);
  const edited = draftLogic.lessonQuestion({...card,translation:"索取费用"},{level:"A2",goal:"reading"});
  const reuse = draftLogic.restoreLesson(state,edited);
  assert.equal(reuse.answer,"收取费用");
  assert.equal(reuse.assisted,true);
  assert.deepEqual(reuse.recognition, {mode:"fill", phase:"answer", recheck:true});
});

test("a late AI reply cannot overwrite a later attempt", () => {
  const waiting = {mode:"fill",phase:"waiting"};
  const next = {...waiting,answeredAt:123};
  const reply = {verdict:"correct",method:"ai",reusable:true,reason:"同一个意思。"};
  assert.equal(draftLogic.applyMeaningJudge(next,waiting,reply),next);
  assert.equal(draftLogic.applyMeaningJudge(waiting,waiting,reply).answerChange,"ai-add");
  assert.equal(draftLogic.applyMeaningJudge(waiting,waiting,{verdict:"unsure",reusable:false,reason:"语义不明。"}).phase,"ungraded");
});

test("AI judgment uses only the supplied word, answer and context, and rejects malformed equivalence", async () => {
  const {db,row} = await library();
  const card = await row();
  const at = attempt(card,"correct");
  const provider = {provider:"openai",model:"mock-model",secret:"mock"};
  let reply = {verdict:"correct",reusable:false,reason:"仅在这句话里成立。"};
  let calls = 0;
  const fetcher = async (_url, request) => {
    calls++;
    const sent = JSON.parse(JSON.parse(request.body).messages[1].content);
    assert.deepEqual(sent,{term:"charge", source:quote.context, meaning:"收费", answer:"收取费用"});
    return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(reply)}}]});
  };
  const coach = dailyCoach("",()=>db.read(),()=>provider,fetcher,()=>tuesday);
  await db.configure({meaningAI:false});
  await assert.rejects(coach.judgeMeaning(at),/关闭/);
  await db.configure({meaningAI:true});
  await assert.rejects(coach.judgeMeaning({...at,answer:"收费"}),/本地/);
  assert.equal(calls,0);
  assert.deepEqual(await coach.judgeMeaning(at),reply);
  assert.deepEqual(await coach.judgeMeaning({...at,sourceMode:"read"}),reply);
  await assert.rejects(coach.judgeMeaning({...at,sourceMode:"read",url:"https://example.org/unrelated"}),/原句/);
  await assert.rejects(coach.judgeMeaning({...at,sourceMode:"listen"}),/原句/);
  assert.equal(calls,2);
  reply = {verdict:"unsure",reusable:true,reason:"不确定。"};
  await assert.rejects(coach.judgeMeaning(at),/格式/);
  assert.equal((await row()).acceptedMeanings,undefined);
});

test("a long legal choice can be confirmed", async () => {
  const {db,id,row} = await library();
  const long = "收费".repeat(1100);
  await db.editMeaning({id,translation:long});
  const card = await row();
  await db.meaning(attempt(card,"correct",{mode:"choice",answer:long,judgedBy:"local"}),tuesday);
  assert.equal((await row()).course.history[0].meaning.answer,long);
});

test("editing a meaning can revoke previously accepted wording without losing the review date", async () => {
  const {db,id,row} = await library();
  const due = (await row()).due;
  await db.acceptedMeaning({id,action:"add",text:"收取费用"},monday);
  await db.editMeaning({id,translation:"指控"},tuesday);
  const edited = await row();
  assert.equal(edited.acceptedMeanings[0].revokedAt,tuesday);
  assert.equal(edited.due,due);
});

test("an option newly accepted as equivalent cannot be committed as a wrong answer", async () => {
  const {db,id,row} = await library();
  const a = attempt(await row(),"wrong",{mode:"choice",judgedBy:"local"});
  await db.acceptedMeaning({id,action:"add",text:a.answer},tuesday);
  assert.equal((await db.meaning(a,tuesday)).state,"refresh-question");
  assert.equal((await row()).course,undefined);
});

test("restoring a reported question preserves the skip record separately from attempts", async () => {
  const {db,id,row} = await library();
  await db.meaning(attempt(await row(),"issue"),tuesday);
  await db.resolveMeaningIssue({id,context:quote.context,url:quote.url},tuesday+1);
  const card = await row();
  assert.equal(card.meaningIssues[0].resolvedAt,tuesday+1);
  assert.equal(card.course,undefined);
  assert.equal(planFolioDay([card],5,tuesday+1).queue.length,1);
});

test("a hinted correction records the actual answer without advancing spaced review", async () => {
  const {db,row} = await library();
  await db.meaning(attempt(await row(),"unknown",{answer:"",judgedBy:"local"}), tuesday);
  const missed = await row();
  await db.meaning(attempt(missed,"correct",{answer:"收费",judgedBy:"local",assisted:true,retryAt:tuesday}),tuesday+1);
  const latest = await row();
  assert.equal(latest.due,missed.due);
  assert.equal(latest.course.history[0].outcome,"forgot");
  assert.equal(latest.course.history[0].correction.result,"corrected");
  assert.equal(latest.course.history[0].correction.meaning.assisted,true);
});

test("a missed fourteen-day review is retried tomorrow and recovers at seven days", async () => {
  const {db,row} = await library();
  const backup = await db.read();
  backup.records[0].course = {stage:"maintain",history:[]};
  backup.records[0].reading = {interval:14,remedial:false};
  let data = {englishLearningV1:backup};
  const restored = new LearningStore({get:async()=>structuredClone(data),set:async next=>{data=structuredClone(next);}},true);
  const live = async () => (await restored.read()).records[0];
  await restored.meaning(attempt(await live(),"unknown",{answer:"",judgedBy:"local"}), tuesday);
  assert.equal((await live()).due,afterLocalDays(tuesday,1));
  assert.equal(stageOf(await live()),"maintain");
  await restored.meaning(attempt(await live(),"correct",{answer:"收费",judgedBy:"local",sourceAccess:"saved"}),wednesday);
  assert.equal((await live()).due,afterLocalDays(wednesday,7));
  assert.equal((await live()).course.history[1].meaning.url,quote.url);
  assert.equal((await live()).course.history[1].sourceAccess,"saved");
  assert.equal((await row()).course,undefined);
});

test("a flagged replacement source leaves the same-day correction queue after reassigning the old source", async () => {
  const {db,id,row} = await library();
  const newSource = {...quote,context:"They charge a fee at the door.",url:"https://example.org/door"};
  await db.capture({...newSource,senseId:id},monday);
  const another = await db.capture({...quote,context:"I charge the battery.",url:"https://example.org/battery",translation:"充电",senseId:"new"},monday);
  await db.meaning(attempt(await row(),"wrong",{judgedBy:"manual",answer:"充电"}),tuesday);
  await db.moveSource({id,targetId:another.id,context:quote.context,url:quote.url},tuesday+1);
  const replaced = await row();
  assert.equal(focusOf(replaced).context,newSource.context);
  assert.equal(pendingFolioChecks([replaced],tuesday+1).length,1);
  await db.meaning(attempt(replaced,"issue",{retryAt:tuesday}),tuesday+2);
  assert.equal(pendingFolioChecks([await row()],tuesday+2).length,0);
});
