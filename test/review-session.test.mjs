import assert from "node:assert/strict";
import {test} from "node:test";
import {startReviewSession, advanceReview} from "../desk/app/review-session.ts";
import {afterLocalDays, focusOf, planFolioDay, stageOf, todayWarmup} from "../src/learning/course.js";
import {LearningStore} from "../src/learning/store.js";
import {lessonQuestion, resumeLesson, saveLessonDraft} from "../desk/app/lesson-draft.ts";

test("a missed card comes back after two other cards and stops after two repeat misses", () => {
  let session = startReviewSession(["a","b","c","d"]);
  session = advanceReview(session,"miss");
  assert.deepEqual(session.queue.map(item=>item.id),["b","c","a","d"]);
  for (const answer of ["correct","correct","miss","correct","miss"]) session = advanceReview(session,answer);
  assert.equal(session.queue.length,0);
  assert.deepEqual(session.results.get("a"),{first:"miss",latest:"miss"});
});

test("a ten-card plan leaves room for three due new cards alongside reviews", () => {
  const now = +new Date(2026,11,12,16);
  const card = {text:"harbor",translation:"港口",context:"A ship came into the harbor.",url:"",
    learning:true,created:now-86400000,due:now-100};
  const reviews = Array.from({length:16},(_,i) => ({...card,id:`review-${i}`,
    course:{stage:"recall",history:[{at:now-3*86400000,stage:"recall",outcome:"independent"}]}}));
  const fresh = Array.from({length:6},(_,i) => ({...card,id:`new-${i}`}));
  const plan = planFolioDay([...reviews,...fresh],10,now);
  assert.equal(plan.queue.length,10);
  assert.equal(plan.queue.filter(row => !row.course).length,3);
});

test("a flashcard review can replace a phrase's old spelling stage; its first miss is the only scheduled attempt", async () => {
  let data = {};
  const db = new LearningStore({get:async()=>data,set:async next=>{data=structuredClone(next);}},true);
  const created = +new Date(2026,11,10,12);
  const clip = {text:"take turns",context:"We take turns answering.",translation:"轮流",title:"",url:"",kind:"表达"};
  const {id} = await db.capture(clip,created);
  let [card] = (await db.read()).records;
  await db.lesson({...clip,stage:"recall",due:card.due,id,outcome:"independent"},card.due);
  [card] = (await db.read()).records;
  const date = card.due;
  assert.equal(stageOf(card),"rebuild");
  const question = {id,...focusOf(card),stage:stageOf(card),due:card.due,lightweight:true,
    mode:"flashcard",result:"unknown",judgedBy:"local",assisted:false,answer:""};
  await db.meaning(question,date);
  [card] = (await db.read()).records;
  assert.equal(card.due,afterLocalDays(date,1));
  const afterMiss = card.due;
  await db.meaning({...question,due:card.due,stage:stageOf(card),retryAt:date,result:"correct",answer:"轮流"},date+30);
  [card] = (await db.read()).records;
  assert.equal(card.due,afterMiss);
  assert.equal(card.course.history.length,2);
  assert.equal(card.course.history.at(-1).correction.result,"corrected");
});

test("mastering a card exits the session and a correct retry does not count as first-try recall", () => {
  let session = startReviewSession(["a","b"]);
  session = advanceReview(session,"miss");
  session = advanceReview(session,"mastered");
  assert.deepEqual(session.queue.map(item=>item.id),["a"]);
  session = advanceReview(session,"correct");
  assert.equal(session.results.has("b"),false);
  assert.deepEqual(session.results.get("a"),{first:"miss",latest:"correct"});
});

test("the upgraded study flow can still open a user's existing unfinished writing draft", () => {
  const card = {id:"rain",text:"take turns",context:"We take turns answering.",translation:"轮流",url:"",
    learning:true,due:4000,course:{stage:"apply",history:[]},reading:{interval:7,remedial:false}};
  const prefs = {level:"",goal:"mixed"}, draft = {answer:"We take turns cooking.",phase:"answer"};
  const state = {drafts:{}}, date = "2026-12-11";
  saveLessonDraft(state,date,lessonQuestion(card,prefs),draft);
  assert.equal(resumeLesson(state,[card],date,prefs,true)?.card.id,card.id);
});

test("today's warm-up records an exposure without changing tomorrow's due date or formal progress", async () => {
  let data = {};
  const db = new LearningStore({get:async()=>data,set:async next=>{data=structuredClone(next);}},true);
  const now = +new Date(2026,11,11,16);
  const clip = {text:"harbor",translation:"港口",context:"harbor",title:"",url:"",kind:"词汇"};
  const {id} = await db.capture(clip,now);
  assert.deepEqual(todayWarmup((await db.read()).records,now).map(card=>card.id),[id]);
  await db.warmup({id,context:clip.context,url:"",translation:clip.translation},now+1);
  const [card] = (await db.read()).records;
  assert.equal(card.due,afterLocalDays(now,1));
  assert.equal(card.course,undefined);
  assert.equal(card.remembered,0);
  assert.equal(card.meaningExposures.at(-1).question,"warmup");
  assert.equal(todayWarmup([card],now+2).length,0);
  await db.warmup({id,context:clip.context,url:"",translation:clip.translation,at:now+2},now+3);
  await db.warmup({id,context:clip.context,url:"",translation:clip.translation,at:now+2},now+4);
  assert.equal((await db.read()).records[0].meaningExposures.filter(entry=>entry.question==="warmup").length,2);
});
