import { sourceLink, validateEncounter } from "./encounter.js";
import { advanceReading, focusOf, localDate, planFolioDay } from "./course.js";

const assessments = ["independent", "with-translation"];
const entryId = value => typeof value === "string" && /^[a-z0-9-]{1,70}$/i.test(value);
const timestamp = value => Number.isSafeInteger(value) && value >= 0;
const normalize = value => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ").replace(/[‘’]/g,"'").replace(/[“”]/g,'"');
const sameSource = (a,b) => a.url === b.url && normalize(a.context) === normalize(b.context);

export function creditForDate(row, date) {
  return row.reencounters?.findLast(entry => entry.credit?.date === date && entry.credit.revokedAt === undefined)?.credit;
}

function readingSnapshot(value) {
  if (value === undefined) return;
  if (!value || ![0,3,7,14,30].includes(value.interval) || typeof value.remedial !== "boolean" ||
      (value.last14At !== undefined && !timestamp(value.last14At))) throw Error("重遇抵扣的阅读排期记录无效。");
  const {interval,remedial,last14At} = value;
  return {interval,remedial,...(last14At !== undefined ? {last14At} : {})};
}

export function reencounterFields(raw) {
  if (raw.reencounters === undefined) return {};
  if (!Array.isArray(raw.reencounters) || raw.reencounters.length > 3000) throw Error("网页重遇记录无效。");
  const ids = new Set();
  const reencounters = raw.reencounters.map(entry => {
    const {id, context, url, at, assessment, crossArticle, credit} = entry || {};
    if (!entryId(id) || ids.has(id) || typeof context !== "string" || !context.trim() || context.length > 2000 ||
        typeof url !== "string" || !url || url.length > 4096 || !timestamp(at) || !assessments.includes(assessment) ||
        typeof crossArticle !== "boolean") throw Error("网页重遇记录无效。");
    ids.add(id);
    const encounter = {id, context, url:sourceLink(url), at, assessment, crossArticle};
    if (entry.invalidatedAt !== undefined) {
      if (!timestamp(entry.invalidatedAt)) throw Error("重遇归属核对时间无效。");
      encounter.invalidatedAt = entry.invalidatedAt;
    }
    if (credit === undefined) return encounter;
    const {date, at:settledAt, dueBefore, dueAfter, question, readingBefore, readingAfter, revokedAt} = credit || {};
    if (!timestamp(settledAt) || settledAt < at || !/^\d{4}-\d{2}-\d{2}$/.test(date || "") ||
        !timestamp(dueBefore) || !timestamp(dueAfter) ||
        !question || question.due !== dueBefore || typeof question.url !== "string" || question.url.length > 4096 ||
        typeof question.context !== "string" || !question.context.trim() || question.context.length > 2000 ||
        (revokedAt !== undefined && (!timestamp(revokedAt) || revokedAt < settledAt)) ||
        (!crossArticle || (assessment !== "independent" && revokedAt === undefined))) throw Error("网页抵扣记录无效。");
    return {...encounter,credit:{date,at:settledAt,dueBefore,dueAfter,
      question:{url:sourceLink(question.url),context:question.context,due:question.due},
      ...(readingBefore !== undefined ? {readingBefore:readingSnapshot(readingBefore)} : {}),
      ...(readingAfter !== undefined ? {readingAfter:readingSnapshot(readingAfter)} : {}),
      ...(revokedAt !== undefined ? {revokedAt} : {})}};
  });
  return {reencounters};
}

function articleURL(value) {
  const url = new URL(value);
  url.hash = "";
  url.searchParams.delete("t");
  return url.href;
}

function eligibleQuestion(state, row, encounter, now) {
  if (encounter.invalidatedAt !== undefined) return;
  if (!encounter.crossArticle || encounter.assessment !== "independent" || encounter.credit ||
      localDate(encounter.at) !== localDate(now)) return;
  const preferences = state.preferences;
  const {queue} = planFolioDay(state.records, preferences.dailyLoad ?? 5, now, preferences.focusGoal, undefined, preferences);
  const selected = queue.find(card => card.id === row.id && !card.expressionTask && !card.sourceSupplement);
  if (!selected) return;
  const focus = focusOf(selected);
  return {due:selected.due,url:focus.url,context:focus.context};
}

function selectedSense(state, input) {
  if (!entryId(input.id)) throw Error("重遇记录编号无效，请返回原文再试。");
  const row = state.records.find(item => item.id === input.senseId && !item.pendingMeaning && !item.waitingForSource);
  if (!row) throw Error("这个义项已变更，请重新确认。");
  return row;
}

function receipt(state, row, encounter, now) {
  const applied = encounter.credit && encounter.credit.revokedAt === undefined;
  return {state:applied ? "credited" : "recorded", id:row.id, encounter,
    canCredit:!!eligibleQuestion(state,row,encounter,now)};
}

function exposeTranslation(row, encounter) {
  const question = `reencounter:${encounter.id}`;
  row.meaningExposures ??= [];
  if (!row.meaningExposures.some(entry => entry.question === question))
    row.meaningExposures.push({at:encounter.at,question});
}

export function rememberEncounter(state, raw, input, now = Date.now()) {
  const row = selectedSense(state,input);
  const clip = validateEncounter(raw);
  if (!assessments.includes(input.assessment) || !clip.url || clip.sourceType && clip.sourceType !== "web")
    throw Error("请从真实网页原文确认本次重遇。");
  const forms = [row.text,row.sourceText,...(row.encounters || []).map(source => source.text)].filter(Boolean);
  if (!forms.some(form => normalize(form) === normalize(clip.text)) && (!input.base || normalize(input.base) !== normalize(row.text)))
    throw Error("请先确认这次词形归入哪个义项。");
  const previous = row.reencounters?.find(entry => entry.id === input.id);
  if (previous) {
    if (!sameSource(previous,clip)) throw Error("这次重遇已记录在另一条原句，请重新操作。");
    return receipt(state,row,previous,now);
  }

  const sources = [row,...(row.encounters || [])];
  const article = articleURL(clip.url);
  const otherArticles = sources.filter(source => source.url && source.sourceType !== "video" && source.sourceType !== "interface" && articleURL(source.url) !== article);
  const crossArticle = otherArticles.length > 0 && !otherArticles.some(source => normalize(source.context) === normalize(clip.context));
  if (!sources.some(source => sameSource(source,clip))) {
    const oldFocus = focusOf(row);
    row.studySource = {context:oldFocus.context,url:oldFocus.url};
    row.encounters = [...(row.encounters || []),{...clip,translation:row.translation,at:now,independent:false,
      ...(normalize(clip.text) !== normalize(row.text) ? {base:row.text} : {})}];
  }
  const encounter = {id:input.id,context:clip.context,url:clip.url,at:now,assessment:input.assessment,crossArticle};
  row.reencounters = [...(row.reencounters || []),encounter];
  if (encounter.assessment === "with-translation") exposeTranslation(row,encounter);
  return receipt(state,row,encounter,now);
}

function encounterById(row, id) {
  const encounter = row.reencounters?.find(entry => entry.id === id);
  if (!encounter) throw Error("这次网页重遇已找不到，请重新打开原文。");
  return encounter;
}

export function applyEncounterCredit(state, input, now = Date.now()) {
  const row = selectedSense(state,input);
  const encounter = encounterById(row,input.id);
  const question = eligibleQuestion(state,row,encounter,now);
  if (!question) return receipt(state,row,encounter,now);
  const dueBefore = row.due;
  const readingBefore = readingSnapshot(row.reading);
  advanceReading(row,"independent",now,false);
  const readingAfter = readingSnapshot(row.reading);
  encounter.credit = {date:localDate(now),at:now,question,dueBefore,dueAfter:row.due,readingBefore,readingAfter};
  return receipt(state,row,encounter,now);
}

export function amendEncounter(state, input, now = Date.now()) {
  const row = selectedSense(state,input);
  const encounter = encounterById(row,input.id);
  if (input.assessment !== undefined && input.assessment !== "with-translation")
    throw Error("可将本次自评改为借助译文才懂。");
  if (input.assessment) {
    encounter.assessment = input.assessment;
    exposeTranslation(row,encounter);
  }
  const credit = encounter.credit;
  if (credit && credit.revokedAt === undefined) {
    credit.revokedAt = now;
    const stillOwnsSchedule = row.due === credit.dueAfter &&
      JSON.stringify(readingSnapshot(row.reading)) === JSON.stringify(credit.readingAfter);
    if (stillOwnsSchedule) {
      row.due = credit.dueBefore;
      if (credit.readingBefore) row.reading = credit.readingBefore;
      else delete row.reading;
    }
  }
  return receipt(state,row,encounter,now);
}
