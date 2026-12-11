import { focusOf, stageOf } from "../../src/learning/course.js";
import { isRecognition } from "../../src/learning/recognition.js";
import type { CoachTask } from "./daily-coach.ts";
import type { Card, MeaningChange, MeaningJudge, MeaningMode, MeaningResult, Outcome, PracticeFeedback, WrittenMeaningFeedback } from "./model.ts";

type LessonPreferences = {level: string; goal: string};
type LessonQuestion = {key: string; cardId: string; task?: CoachTask; recognitionGroup?: string};

export type RecognitionDraft = {
  mode: MeaningMode;
  phase: "answer" | "flipped" | "waiting" | "ungraded" | "manual" | "feedback";
  choices?: string[];
  result?: MeaningResult;
  judgedBy?: MeaningJudge;
  answerChange?: MeaningChange;
  answerStamp?: string | null;
  reason?: string;
  recheck?: boolean;
  answeredAt?: number;
  exposedAt?: number;
  guessed?: boolean;
};

export type LessonDraft = {
  answer: string;
  assisted: boolean;
  hintShown: boolean;
  sourceAccess?: "opened" | "saved";
  phase: "answer" | "revealed" | "stuck" | "choosing" | "choiceChecked";
  variant: boolean;
  captionsShown?: boolean;
  sketchShown?: boolean;
  choices?: string[];
  chosenMeaning?: string;
  aiFeedback?: {note: string; writtenEvidence: string; sourceEvidence: string};
  checkedAnswer?: PracticeFeedback;
  recognition?: RecognitionDraft;
};

export type LessonDrafts = {
  active?: LessonQuestion & {date: string};
  drafts: Record<string, LessonDraft>;
};

export function lessonQuestion(card: Card, preferences: LessonPreferences, task?: CoachTask, retryAt?: number, lightweight = false): LessonQuestion {
  const {context, url, translation, title} = focusOf(card);
  if (card.sourceSupplement) return {cardId:card.id,
    key:JSON.stringify(["source",card.id,card.sourceSupplement,translation])};
  const stage = stageOf(card);
  if (isRecognition(card, stage, lightweight)) {
    const recognitionGroup = JSON.stringify(["meaning",card.id,card.due,stage,retryAt,card.text]).slice(0,-1) + ",";
    const key = recognitionGroup + JSON.stringify([context,url,translation]) + "]";
    return {cardId:card.id, key, task, recognitionGroup};
  }
  const key = JSON.stringify([card.id, card.due, stage, card.text, card.kind, context, url, translation, title,
    preferences.level, preferences.goal, task?.question, task?.hint, task?.evidence, ...(retryAt === undefined ? [] : [retryAt])]);
  return {cardId: card.id, key, task};
}

export function restoreLesson(state: LessonDrafts, question: LessonQuestion) {
  const saved = state.drafts[question.key];
  if (saved) return {...saved, ...(saved.recognition ? {recognition:{...saved.recognition}} : {})};
  const group = question.recognitionGroup;
  if (!group) return;
  const prior = Object.entries(state.drafts).findLast(([key]) => key.startsWith(group))?.[1];
  if (prior?.recognition) {
    const exposed = ["manual","feedback","flipped"].includes(prior.recognition.phase);
    const mode = prior.recognition.mode;
    const recognition: RecognitionDraft = {mode, phase:"answer", recheck:true};
    return {...prior, answer:mode === "fill" ? prior.answer : "", assisted:prior.assisted || exposed, sourceAccess:undefined, recognition};
  }
}

export function resumeLesson(state: LessonDrafts, eligible: Card[], date: string, preferences: LessonPreferences, lightweight = false) {
  const active = state.active;
  if (!active || active.date !== date || !state.drafts[active.key]) return;
  const card = eligible.find(row => row.id === active.cardId && row.learning && !row.pendingMeaning);
  if (!card) return;
  const question = lessonQuestion(card,preferences,active.task,undefined,lightweight);
  if (question.key === active.key || (active.recognitionGroup && question.recognitionGroup === active.recognitionGroup))
    return {card,task:active.task};
  if (lightweight && !active.recognitionGroup &&
    lessonQuestion(card,preferences,active.task).key === active.key) return {card,task:active.task};
}

export function saveLessonDraft(state: LessonDrafts, date: string, question: LessonQuestion, draft: LessonDraft) {
  state.active = {...question, date};
  const group = question.recognitionGroup;
  if (group) for (const key of Object.keys(state.drafts)) {
    if (key !== question.key && key.startsWith(group)) delete state.drafts[key];
  }
  state.drafts[question.key] = {...draft};
}

export function clearLessonDraft(state: LessonDrafts, question: LessonQuestion) {
  if (state.active?.key === question.key) delete state.active;
  delete state.drafts[question.key];
}

export function setPracticeFeedback(draft: LessonDraft, result?: PracticeFeedback) {
  draft.checkedAnswer = result;
  draft.phase = result?.verdict === "unsure" ? "answer" : "revealed";
}

export function submissionOutcome(draft: LessonDraft): Outcome {
  if (draft.phase === "stuck") return "forgot";
  return draft.assisted ? "hint" : "independent";
}

export function applyMeaningJudge(current: RecognitionDraft, waiting: RecognitionDraft, reply: WrittenMeaningFeedback): RecognitionDraft {
  if (current !== waiting || current.phase !== "waiting") return current;
  if (reply.verdict === "unsure") return {...current,phase:"ungraded",reason:reply.reason};
  return {...current,phase:"feedback",result:reply.verdict,judgedBy:reply.method,reason:reply.reason,
    answerChange:reply.reusable && !current.answerStamp ? "ai-add" : undefined};
}
