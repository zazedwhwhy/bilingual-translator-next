import test from "node:test";
import assert from "node:assert/strict";
import {advanceReading, afterLocalDays, learningWeek, localDate, planFolioDay} from "../src/learning/course.js";

test("repeated misses keep the original interval until a single successful recovery", () => {
  const now = +new Date(2026,10,26,12);
  const row = {reading:{interval:14,remedial:false}};
  advanceReading(row,"forgot",now);
  advanceReading(row,"hint",afterLocalDays(now,1));
  advanceReading(row,"independent",afterLocalDays(now,2));
  assert.equal(row.reading.interval,7);
  assert.equal(row.due,afterLocalDays(now,9));
  advanceReading(row,"independent",row.due);
  advanceReading(row,"independent",row.due);
  assert.equal(row.reading.interval,14);
  const previous = row.reading.last14At;
  advanceReading(row,"independent",row.due,false);
  assert.equal(row.reading.last14At,previous);
  advanceReading(row,"independent",row.due);
  assert.equal(row.reading.interval,30);
});

test("weekly recall requires 24 actual hours at answer time and does not count a guess or old evidence gaps", () => {
  const monday = +new Date(2026,10,23,0,2), day = 86400000;
  const row = (id,offset,extra={}) => ({id,text:id,course:{history:[{at:monday,outcome:"independent",
    meaning:{mode:"fill",result:"correct",answeredAt:monday-240000,previousExposureAt:monday-240000-offset,...extra}}]}});
  const report = learningWeek([row("yes",day),row("short",day-1),row("guess",day,{guessed:true}),
    row("old",day,{previousExposureAt:undefined})],monday);
  assert.deepEqual(report.first.map(e => e.text),["yes"]);
  assert.equal(report.count,4);
  assert.ok(report.days.has(localDate(monday)));
});

test("review only is local to the requested day", () => {
  const now = +new Date(2026,10,24,12);
  const fresh = {id:"one",text:"cat",context:"A cat ran.",learning:true,created:now-86400000,due:now};
  const prefs = {reviewOnlyDate:localDate(now)};
  assert.equal(planFolioDay([fresh],3,now,"mixed",undefined,prefs).queue.length,0);
  assert.equal(planFolioDay([fresh],3,afterLocalDays(now,1),"mixed",undefined,prefs).queue.length,1);
});
