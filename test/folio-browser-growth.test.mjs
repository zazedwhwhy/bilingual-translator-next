import assert from "node:assert/strict";
import test from "node:test";
import { LearningStore } from "../src/learning/store.js";
import { contiguousCaption } from "../src/content/encounter.js";

const monday = new Date(2026, 10, 23, 19).getTime();
const tuesday = new Date(2026, 10, 24, 19).getTime();
const firstSource = { text:"waive", context:"We waive the fee.", url:"https://example.test/bank", title:"Bank", translation:"免收" };

function library() {
  let value = {};
  return new LearningStore({
    get: async () => structuredClone(value),
    set: async next => { value = structuredClone(next); },
  }, true);
}

test("a capture kept for later stays out of the schedule after resolving its missing meaning", async () => {
  const store = library();
  const pending = await store.capture({ ...firstSource, translation:"", deferMeaning:true, saveForLater:true }, monday);
  await store.resolveMeaning({ id:pending.id, translation:"免收" }, tuesday);
  const [row] = (await store.read()).records;
  assert.equal(row.context, firstSource.context);
  assert.equal(row.learning, false);
  assert.equal(row.due, 0);
});

test("an inflected form can be confirmed as a source for an existing sense", async () => {
  const store = library();
  const original = await store.capture(firstSource, monday);
  const clip = { ...firstSource, text:"waived", context:"The bank waived the fee.", base:"waive" };
  const choice = await store.capture(clip, monday);
  assert.equal(choice.state, "choose");
  assert.equal(choice.senses[0].id, original.id);
  await store.capture({ ...clip, senseId:original.id }, monday);
  const [row] = (await store.read()).records;
  assert.equal(row.encounters[0].text, "waived");
  assert.equal(row.encounters[0].context, clip.context);
});

test("an intentional cross-article encounter can satisfy one planned slot and can be withdrawn", async () => {
  const {rememberEncounter, applyEncounterCredit, creditForDate, amendEncounter} = await import("../src/learning/reencounter.js");
  const {localDate} = await import("../src/learning/course.js");
  const store = library();
  const original = await store.capture(firstSource, monday);
  const source = { ...firstSource, type:"web", url:"https://example.test/library", context:"The library will waive all fines." };
  const input = { id:"read-1", senseId:original.id, assessment:"independent" };
  for (let n = 0; n < 2; n++) {
    const receipt = await store.mutate(state => rememberEncounter(state, source, input, tuesday));
    assert.equal(receipt.canCredit, true);
  }
  const originalDue = (await store.read()).records[0].due;
  const settle = () => store.mutate(state => applyEncounterCredit(state, input, tuesday));
  await Promise.all([settle(), settle()]);
  let [row] = (await store.read()).records;
  assert.equal(row.reencounters.length, 1);
  assert.equal(row.encounters.length, 1);
  assert.ok(creditForDate(row, localDate(tuesday)));
  assert.ok(row.due > originalDue);
  assert.equal(row.course?.history.length ?? 0, 0);

  await store.mutate(state => amendEncounter(state, {...input, assessment:"with-translation"}, tuesday + 1000));
  [row] = (await store.read()).records;
  assert.equal(row.reencounters[0].assessment, "with-translation");
  assert.equal(creditForDate(row, localDate(tuesday)), undefined);
  assert.equal(row.due, originalDue);
  assert.equal(row.encounters[0].context, source.context);
});

test("a repost and an independent reencounter on the same source do not qualify for cross-article credit", async () => {
  const {rememberEncounter} = await import("../src/learning/reencounter.js");
  const store = library();
  const original = await store.capture(firstSource, monday);
  const input = { senseId:original.id, assessment:"independent" };
  const repost = { ...firstSource, type:"web", url:"https://example.test/bank-reposted" };
  const repeatedSentence = await store.mutate(state => rememberEncounter(state, repost, {...input, id:"repost"}, tuesday));
  assert.equal(repeatedSentence.canCredit, false);
  assert.equal(repeatedSentence.encounter.crossArticle, false);
  const row = (await store.read()).records[0];
  assert.equal(row.encounters.length, 1);
});

test("confirmed excerpt spans persist at their original offsets", async () => {
  const store = library();
  const clip = { ...firstSource, text:"rule out", context:"They ruled that possibility out.",
    targetRanges:[{start:5,end:10},{start:28,end:31}] };
  await store.capture(clip,monday);
  const [row] = (await store.read()).records;
  assert.deepEqual(row.targetRanges.map(({start,end}) => row.context.slice(start,end)),["ruled","out"]);
});

test("a real cue sequence supplies the range of a complete subtitle sentence", () => {
  const cue = (startTime,endTime,textContent) => ({startTime,endTime,getCueAsHTML:() => ({textContent})});
  const first = cue(10,12,"The library decided"), middle = cue(12,14,"to waive"), last = cue(14,15,"all late fees.");
  const next = cue(15,16,"A different sentence.");
  assert.deepEqual(contiguousCaption({activeCues:[middle],cues:[first,middle,last,next]}),
    {text:"The library decided to waive all late fees.",videoRange:{start:10,end:15}});
  assert.deepEqual(contiguousCaption({activeCues:[middle],cues:[middle]}),{text:"to waive"});
});
