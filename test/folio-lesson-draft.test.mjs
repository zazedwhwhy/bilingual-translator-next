import test from "node:test";
import assert from "node:assert/strict";
import { lessonQuestion, restoreLesson, resumeLesson, saveLessonDraft, submissionOutcome } from "../desk/app/lesson-draft.ts";

const first = {id: "work-out-sense-1", text: "work out", context: "The plan did work out.", url: "https://example.org/plan",
  translation: "奏效", due: 2, step: 0, learning: true, articleTitle: "The plan"};
const other = {...first, id: "work-out-sense-2", context: "I work out every morning.", translation: "锻炼"};
const preferences = {level: "A2", goal: "reading"};
const draft = {answer: "it succeeded", assisted: true, hintShown: true, phase: "answer", variant: false};
const firstQuestion = lessonQuestion(first, preferences);
const openingDay = "2026-11-22", followingDay = "2026-11-23";

function persisted() {
  const state = {drafts: {}};
  saveLessonDraft(state, openingDay, firstQuestion, draft);
  return JSON.parse(JSON.stringify(state));
}

test("same-day unfinished question can be pinned after the due queue changes", () => {
  const state = persisted();
  assert.equal(resumeLesson(state, [other, first], openingDay, preferences)?.card.id, first.id);
  assert.equal(resumeLesson(state, [other], openingDay, preferences), undefined);
  assert.equal(resumeLesson(state, [other, {...first, learning: false}], openingDay, preferences), undefined);
});

test("next day uses the freshly ranked queue and restores the draft when the same question comes up", () => {
  const state = persisted();
  assert.equal(resumeLesson(state, [other, first], followingDay, preferences), undefined);
  const otherQuestion = lessonQuestion(other, preferences);
  saveLessonDraft(state, followingDay, otherQuestion, {...draft, answer: "exercise"});
  assert.equal(restoreLesson(state, firstQuestion)?.answer, "it succeeded");
  assert.equal(restoreLesson(state, firstQuestion)?.hintShown, true);
});

test("a changed prompt, sense, answer key or display mode cannot reuse the old draft", () => {
  const state = persisted();
  for (const replacement of [other, {...first, context: "Things can work out."}, {...first, due: 3}, {...first, translation: "最终成功"}]) {
    assert.equal(restoreLesson(state, lessonQuestion(replacement, preferences)), undefined);
  }
  assert.equal(restoreLesson(state, lessonQuestion(first, {level: "C1", goal: "reading"})), undefined);
  assert.equal(restoreLesson(state, lessonQuestion(first, preferences, {
    question: "这项计划最后怎么样？", hint: "回想这项计划的结果", evidence: "The plan",
  })), undefined);
});

test("stopping at the self-rating reveal retains the locked assessment across restart", () => {
  const state = persisted();
  saveLessonDraft(state, openingDay, firstQuestion, {...draft, assisted: false, hintShown: false, phase: "revealed"});
  const reopened = JSON.parse(JSON.stringify(state));
  const saved = restoreLesson(reopened, firstQuestion);
  assert.equal(saved.phase, "revealed");
  assert.equal(submissionOutcome(saved), "independent");
  assert.equal(submissionOutcome({...saved, assisted: true}), "hint");
  assert.equal(submissionOutcome({...saved, phase: "stuck"}), "forgot");
});
