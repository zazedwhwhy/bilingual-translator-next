export const meaningModes = ["choice", "flashcard", "fill"];
export const meaningResults = ["correct", "wrong", "unknown"];
const judges = ["local", "ai", "manual"];
const parts = /^(n|v|vi|vt|adj|adv|prep|conj|pron|num|interj)\.(?:\s*|\u3000)/i;
export const meaningPart = value => value.match(parts)?.[1].toLowerCase() || "";

export function meaningKey(value) {
  return value.normalize("NFKC").trim().replace(parts, "").toLowerCase()
    .replace(/\s+/g, " ").replace(/^[。.!！?？]+|[。.!！?？]+$/gu, "").trim();
}

export function isRecognition(row, stage, lightweight = false) {
  if (lightweight && !row.expression?.enabled) return true;
  return (stage === "recall" || stage === "maintain") &&
    (!!row.reading || (row.kind ? row.kind === "词汇" : !/\s/.test(row.text.trim())));
}

export function acceptedEntry(row, answer) {
  const key = meaningKey(answer);
  return row.acceptedMeanings?.find(entry => meaningKey(entry.text) === key);
}

export function meaningAnswerStamp(row, answer) {
  const entry = acceptedEntry(row, answer);
  return entry ? entry.revokedAt === undefined ? `active:${entry.at}` : `revoked:${entry.revokedAt}` : null;
}

export function matchesMeaning(row, reference, answer) {
  const key = meaningKey(answer);
  if (!key) return false;
  const entry = acceptedEntry(row, answer);
  return key === meaningKey(reference) || Boolean(entry && entry.revokedAt === undefined);
}

export function hasEquivalentDistractor(row, reference, options) {
  return options.some(value => typeof value === "string" && value !== reference && matchesMeaning(row,reference,value));
}

export function meaningChoices(row, reference, records, random = Math.random) {
  const target = row.text.trim().toLowerCase();
  const targetPart = meaningPart(reference).replace(/^(vi|vt)$/, "v");
  const choices = [reference];
  const used = new Set([reference, ...(row.acceptedMeanings || []).map(e => e.text)].map(meaningKey));
  const intersects = key => [...used].some(other => key === other || key.includes(other) || other.includes(key));
  const sameWriting = [], distinctParts = [];
  for (const candidate of records) {
    if (candidate.id === row.id || candidate.pendingMeaning) continue;
    if (candidate.text.trim().toLowerCase() === target) sameWriting.push(candidate);
    else {
      const part = meaningPart(candidate.translation).replace(/^(vi|vt)$/, "v");
      if (targetPart && part && part !== targetPart) distinctParts.push(candidate);
    }
  }
  for (const candidate of [...sameWriting, ...distinctParts]) {
    if (choices.length === 4) break;
    const keys = [candidate.translation, ...(candidate.acceptedMeanings || []).map(e => e.text)].map(meaningKey).filter(Boolean);
    if (!keys.length || keys.some(intersects)) continue;
    choices.push(candidate.translation);
    keys.forEach(key => used.add(key));
  }
  if (choices.length !== 4) return [];
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}

const timestamp = at => Number.isSafeInteger(at) && at >= 0;
const string = (value, max) => typeof value === "string" && value.length <= max;

export function recognitionFields(row) {
  const fields = {};
  if (row.reading !== undefined) {
    const r = row.reading;
    if (!r || ![0,3,7,14,30].includes(r.interval) || typeof r.remedial !== "boolean" ||
        (r.last14At !== undefined && !timestamp(r.last14At))) throw Error("阅读排期无效。");
    fields.reading = {interval:r.interval, remedial:r.remedial, ...(r.last14At !== undefined ? {last14At:r.last14At} : {})};
  }
  if (row.promptViews !== undefined) {
    if (!Array.isArray(row.promptViews) || !row.promptViews.every(v => v && timestamp(v.at) && (v.due === undefined || timestamp(v.due)) && string(v.context,2000))) throw Error("题面展示记录无效。");
    fields.promptViews = row.promptViews.map(({at,context,due}) => ({at,context,...(due !== undefined ? {due} : {})}));
  }
  if (row.meaningExposures !== undefined) {
    if (!Array.isArray(row.meaningExposures) || !row.meaningExposures.every(e => e && timestamp(e.at) && string(e.question,150))) throw Error("释义展示记录无效。");
    fields.meaningExposures = row.meaningExposures.map(({at,question}) => ({at,question}));
  }
  if (row.acceptedMeanings !== undefined) {
    const entries = row.acceptedMeanings;
    if (!Array.isArray(entries) || entries.length > 300 || !entries.every(entry => entry &&
      string(entry.text, 2000) && meaningKey(entry.text) && ["manual", "ai"].includes(entry.addedBy) &&
      timestamp(entry.at) && (entry.revokedAt === undefined || timestamp(entry.revokedAt))) ||
      new Set(entries.map(e => meaningKey(e.text))).size !== entries.length) throw Error("可接受答案记录损坏。");
    fields.acceptedMeanings = entries.map(({text, addedBy, at, revokedAt}) =>
      ({text, addedBy, at, ...(revokedAt !== undefined ? {revokedAt} : {})}));
  }
  if (row.meaningIssues !== undefined) {
    if (!Array.isArray(row.meaningIssues) || row.meaningIssues.length > 3001 || !row.meaningIssues.every(issue => issue &&
      string(issue.context, 6000) && string(issue.url, 4096) && timestamp(issue.at) &&
      (issue.resolvedAt === undefined || timestamp(issue.resolvedAt)) &&
      (issue.translation === undefined || string(issue.translation,12000)))) throw Error("待检查题目记录损坏。");
    fields.meaningIssues = row.meaningIssues.map(({context, url, at, resolvedAt, translation}) => ({context, url, at,
      ...(resolvedAt !== undefined ? {resolvedAt} : {}), ...(translation !== undefined ? {translation} : {})}));
  }
  return fields;
}

export function hasMeaningIssue(row, source) {
  return Boolean(row.meaningIssues?.some(e => e.resolvedAt === undefined && e.context === source.context && e.url === source.url));
}

export function recognitionHistoryFields(entry) {
  const fields = {};
  const {meaning, correction} = entry;
  if (meaning !== undefined) {
    if (!meaning || !meaningModes.includes(meaning.mode) || !meaningResults.includes(meaning.result) ||
        !judges.includes(meaning.judgedBy) || !string(meaning.answer, 12000) ||
        typeof meaning.assisted !== "boolean" || !string(meaning.context, 6000) ||
        !string(meaning.url, 4096) || !string(meaning.translation, 12000)) throw Error("认义作答记录损坏。");
    const {mode, result, judgedBy, answer, assisted, context, url, translation} = meaning;
    fields.meaning = {mode, result, judgedBy, answer, assisted, context, url, translation};
    for (const key of ["answeredAt","previousExposureAt","invalidatedAt"]) {
      if (meaning[key] === undefined) continue;
      if (!timestamp(meaning[key])) throw Error("认义时间无效。");
      fields.meaning[key] = meaning[key];
    }
    if (meaning.before !== undefined) {
      const previous = meaning.before;
      if (!previous || !timestamp(previous.due) || !previous.reading) throw Error("答前排期无效。");
      fields.meaning.before = {due:previous.due,reading:recognitionFields({reading:previous.reading}).reading};
    }
    if (meaning.guessed === true) fields.meaning.guessed = true;
  }
  if (correction !== undefined) {
    if (!correction || !timestamp(correction.at) || !["corrected", "deferred"].includes(correction.result))
      throw Error("订正记录损坏。");
    fields.correction = {at: correction.at, result: correction.result,
      ...recognitionHistoryFields({meaning:correction.meaning})};
  }
  return fields;
}

export function validateMeaningResult(row, attempt) {
  const {mode, result, judgedBy, assisted} = attempt;
  const max = mode === "fill" ? 2000 : 12000;
  if (!meaningModes.includes(mode) || !meaningResults.includes(result) || !judges.includes(judgedBy) ||
      !string(attempt.answer, max) || typeof assisted !== "boolean") throw Error("认义答案格式无效。");
  const answer = attempt.answer.trim();
  if (result === "unknown" ? (answer !== "" || judgedBy !== "local") : !meaningKey(answer))
    throw Error("请先作答或选「不知道」。");
  if (mode === "choice" && judgedBy !== "local") throw Error("请选择当前题的释义选项。");
  if (mode === "flashcard" && (judgedBy !== "local" || result === "wrong")) throw Error("请选择闪卡的记忆程度。");
  if (result !== "unknown" && judgedBy === "local") {
    const matched = mode === "fill" ? matchesMeaning(row, attempt.translation, answer) : answer === attempt.translation;
    if (matched !== (result === "correct") || (mode === "fill" && !matched)) throw Error("请重新核对该释义。");
  }
  return {mode, result, judgedBy, assisted, answer, context:attempt.context, url:attempt.url, translation:attempt.translation};
}
