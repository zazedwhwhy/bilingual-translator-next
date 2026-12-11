import { sourceLink, validateEncounter, pageTranslationFields, sourceDetails } from "./encounter.js";
import { advanceReading, afterLocalDays, courseFields, finishStep, focusOf, pendingFolioChecks, pendingWordChecks, sameEnglish, recordReturn, planDay, localDate, stageOf, todayWarmup } from "./course.js";
import { reminderStatus, validTime } from "./reminder.js";
import { amendEncounter, reencounterFields } from "./reencounter.js";
import { replayFields, finishReplay } from "./replay.js";
import { expressionComparisonFields, expressionFields, invalidateExpression } from "./expression.js";
import { acceptedEntry, hasEquivalentDistractor, hasMeaningIssue, isRecognition, meaningAnswerStamp, meaningKey, meaningModes,
  recognitionFields, validateMeaningResult } from "./recognition.js";
const KEY = "englishLearningV1";
const defaults = { enabled: false, level: "B1", preference: "practical" };
const reviewDefaults = {meaningMode:"choice",autoSpeak:true,autoAdvance:false};
const bad = (message) => {
  throw Object.assign(Error(message), { code: "LEARNING_INVALID" });
};
const clean = (v, max, required = false) => {
  if (typeof v !== "string" || v.length > max || (required && !v.trim()))
    bad("学习资料格式无效或过长");
  return v.trim();
};
export const identity = (text) =>
  text.trim().toLowerCase().replace(/\s+/g, " ");
function sourceURL(value = "") {
  if (!value) return "";
  const u = new URL(value);
  if (!["http:", "https:"].includes(u.protocol)) bad("来源地址无效");
  return sourceLink(u.href);
}
function prefs(p) {
  if (
    !p ||
    typeof p.enabled !== "boolean" ||
    !["A1", "A2", "B1", "B2", "C1", "C2"].includes(p.level) ||
    !["practical", "article"].includes(p.preference)
  )
    bad("学习设置无效");
  if (p.dailyLoad !== undefined && ![3,5,8,10,15,20].includes(p.dailyLoad)) bad("每日学习量无效");
  if (p.focusGoal !== undefined && !["mixed","reading","listening"].includes(p.focusGoal)) bad("学习方向无效");
  const routine = {};
  if (p.meaningMode !== undefined) {
    if (!meaningModes.includes(p.meaningMode)) bad("认义题型无效");
    routine.meaningMode = p.meaningMode;
  }
  for (const [field,label] of [["autoSpeak","自动发音"],["autoAdvance","自动进入下一题"]]) {
    if (p[field] === undefined) continue;
    if (typeof p[field] !== "boolean") bad(label + "设置无效");
    routine[field] = p[field];
  }
  if (p.meaningAI !== undefined) {
    if (typeof p.meaningAI !== "boolean") bad("AI 判释义设置无效");
    routine.meaningAI = p.meaningAI;
  }
  if (p.extraGroups !== undefined) {
    if (!Number.isSafeInteger(p.extraGroups) || p.extraGroups < 0 || p.extraGroups > 1000) bad("追加组数无效");
    routine.extraGroups = p.extraGroups;
  }
  if (p.weeklyTarget !== undefined) {
    if (![3,5,7].includes(p.weeklyTarget)) bad("每周目标无效");
    routine.weeklyTarget = p.weeklyTarget;
  }
  if (p.reminderTime !== undefined) {
    if (!validTime(p.reminderTime)) bad("提醒时间无效");
    routine.reminderTime = p.reminderTime;
  }
  for (const field of ["announcedDate","mutedDate","reviewOnlyDate","groupDate"]) {
    if (p[field] === undefined) continue;
    if (typeof p[field] !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(p[field])) bad("提醒日期无效");
    routine[field] = p[field];
  }
  if (p.snoozeUntil !== undefined) {
    if (!Number.isSafeInteger(p.snoozeUntil) || p.snoozeUntil < 0) bad("稍后提醒时间无效");
    routine.snoozeUntil = p.snoozeUntil;
  }
  return { ...routine, ...(p.focusGoal ? {focusGoal:p.focusGoal} : {}), ...(p.dailyLoad ? {dailyLoad:p.dailyLoad} : {}), enabled: p.enabled, level: p.level, preference: p.preference, ...(p.chosenLevel === true ? {chosenLevel: true} : {}) };
}
const memoFields = ["sentence", "parts", "scene", "sketch", "reply", "replyGoal"];
function memoField(key, value) {
  if (!memoFields.includes(key)) bad("未知记忆方式");
  if (key !== "sketch") return clean(value, 1600);
  const path = clean(value, 18000);
  if (path && !path.split("|").every(stroke => stroke.split(" ").every(point => {
    if (!/^\d{1,3},\d{1,3}$/.test(point)) return false;
    const [x, y] = point.split(",").map(Number);
    return x <= 320 && y <= 120;
  }))) bad("记忆图笔迹格式无效");
  return path;
}
function record(raw, bySense = false) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    bad("学习记录格式无效");
  const text = clean(raw.text, 6000, true);
  const pendingMeaning = bySense && raw.pendingMeaning === true;
  const translation = clean(raw.translation, 12000, !pendingMeaning);
  if (pendingMeaning && (translation || raw.learning !== false || raw.course || raw.encounters?.length))
    bad("待补释义的摘录含有无效学习进度");
  const annotation = {};
  if (pendingMeaning && raw.pendingSaveForLater === true) annotation.pendingSaveForLater = true;
  if (pendingMeaning && raw.pendingBase !== undefined) annotation.pendingBase = clean(raw.pendingBase, 600, true);
  if (bySense && raw.sourceText !== undefined) annotation.sourceText = clean(raw.sourceText, 600, true);
  if (raw.memo !== undefined) {
    if (!raw.memo || typeof raw.memo !== "object" || Array.isArray(raw.memo)) bad("记忆笔记无效");
    annotation.memo = Object.fromEntries(Object.entries(raw.memo).map(([key, value]) => [key, memoField(key, value)]));
  }
  if (raw.kind !== undefined) {
    if (!["词汇", "表达", "句式"].includes(raw.kind)) bad("学习条目类型无效");
    annotation.kind = raw.kind;
  }
  if (raw.articleId !== undefined) annotation.articleId = clean(raw.articleId, 100, true);
  if (raw.articleTitle !== undefined) annotation.articleTitle = clean(raw.articleTitle, 500, true);
  if (raw.encounters !== undefined) {
    if (!Array.isArray(raw.encounters) || raw.encounters.length > (bySense ? 3000 : 12)) bad("重遇记录格式无效");
    annotation.encounters = raw.encounters.map(e => {
      const sample = validateEncounter(e);
      if (identity(e.base ?? sample.text) !== identity(text) || typeof e.independent !== "boolean") bad("重遇表达不一致");
      if (e.at !== undefined && (!Number.isSafeInteger(e.at) || e.at < 0)) bad("重遇时间无效");
      return {...sample, translation:clean(e.translation,12000,true), independent:e.independent,
        ...(e.base !== undefined ? {base:clean(e.base,600,true)} : {}), ...(e.at !== undefined ? {at:e.at} : {})};
    });
  }
  if (bySense && raw.waitingForSource === true) {
    if (raw.context || raw.url || raw.learning || raw.encounters?.length) bad("等待出处的义项已有原句或正在复习");
    annotation.waitingForSource = true;
    if (raw.resumeWithSource === true) annotation.resumeWithSource = true;
  }
  if (bySense && raw.pastSources !== undefined) {
    if (!Array.isArray(raw.pastSources) || raw.pastSources.length > 3000) bad("历史出处格式无效");
    annotation.pastSources = raw.pastSources.map(source => {
      const sample = validateEncounter(source);
      if (identity(source.base ?? sample.text) !== identity(text)) bad("历史出处的写法不一致");
      return {...sample,translation:clean(source.translation,12000,true),
        ...(source.base !== undefined ? {base:clean(source.base,600,true)} : {})};
    });
  }
  return {
    ...annotation,
    ...courseFields(raw),
    ...replayFields(raw),
    ...(bySense ? recognitionFields(raw) : {}),
    ...(bySense ? reencounterFields(raw) : {}),
    ...(bySense ? expressionFields(raw) : {}),
    ...pageTranslationFields(raw),
    ...(bySense ? sourceDetails({...raw, context:raw.context || ""}) : {}),
    id: bySense ? clean(raw.id, 70, true) : identity(text),
    ...(pendingMeaning ? { pendingMeaning: true } : {}),
    text,
    translation,
    context: clean(raw.context ?? "", 2000),
    url: sourceURL(raw.url),
    learning:
      raw.learning ??
      (/^[A-Za-z][A-Za-z\s'’,-]*$/.test(text) &&
        text.split(/\s+/).length <= 12),
    step: 0,
    due: Date.now(),
    remembered: 0,
    forgotten: 0,
    created: Date.now(),
  };
}
function validateRow(r, bySense = false) {
  const base = record(r, bySense);
  if (
    r.id !== base.id ||
    typeof r.learning !== "boolean" ||
    !Number.isInteger(r.step) ||
    r.step < 0 ||
    r.step > 5 ||
    !["due", "created", "remembered", "forgotten"].every(
      (k) => Number.isSafeInteger(r[k]) && r[k] >= 0,
    )
  )
    bad("学习记录损坏，未导入");
  return {
    ...base,
    step: r.step,
    due: r.due,
    remembered: r.remembered,
    forgotten: r.forgotten,
    created: r.created,
  };
}

export function validateFolioLibrary(state) {
  if (!state || state.version !== 2 || !Array.isArray(state.records) || state.records.length > 3000 ||
      (state.revision !== undefined && ![1,2].includes(state.revision)) ||
      !Array.isArray(state.legacyRecords) || state.legacyRecords.length > 3000)
    bad("桌面学习库格式不兼容");
  const records = state.records.map(row => validateRow(row, true));
  if (new Set(records.map(row => row.id)).size !== records.length || records.some(row => row.id === "new"))
    bad("学习库的义项编号重复或无效");
  for (const row of records) {
    if (row.pendingMeaning || row.reading) continue;
    const oldStage = stageOf(row);
    row.reading = {interval:({recall:0,rebuild:3,apply:7,maintain:14})[oldStage],remedial:false};
    if (row.course) row.course.stage = oldStage === "maintain" ? "maintain" : "recall";
  }
  return { version: 2, revision:2, ...expressionComparisonFields(state), preferences: {...reviewDefaults,...prefs(state.preferences)}, records,
    legacyRecords: state.legacyRecords.map(row => validateRow(row)) };
}

export function migrateFolioLibrary(state, now = Date.now()) {
  if (!state || state.version !== 1 || !Array.isArray(state.records) || state.records.length > 3000)
    bad("旧学习库格式不兼容");
  const legacyRecords = [];
  const records = state.records.map(raw => {
    const row = validateRow(raw);
    const id = crypto.randomUUID();
    const sameSense = (row.encounters || []).filter(source => identity(source.translation) === identity(row.translation));
    if (sameSense.length === (row.encounters || []).length) return { ...row, id };
    legacyRecords.push(row);
    return { ...record({ ...row, id, course: undefined, replays: undefined, studySource: undefined,
      memo: undefined, encounters: sameSense }, true), created: row.created, due: afterLocalDays(now, 1) };
  });
  return validateFolioLibrary({ version: 2,
    preferences: state.preferences === undefined ? defaults : state.preferences, records, legacyRecords });
}

function sameSource(a, b) {
  return a.context === b.context && a.url === b.url;
}

function mainSource(row, source) {
  const {context,url} = source;
  row.context = context;
  row.url = url;
  const title = source.title || source.articleTitle;
  if (title) row.articleTitle = title; else delete row.articleTitle;
  delete row.pageTranslation;
  for (const field of ["sourceType", "contextStatus", "contextBefore", "contextAfter", "contextBeforeHint", "contextAfterHint",
    "videoRange", "targetRanges", "sourceText"])
    delete row[field];
  Object.assign(row,pageTranslationFields(source),sourceDetails(source));
  if (source.text !== row.text) row.sourceText = source.text;
}

function attachSource(row, clip, independent, now) {
  if (row.waitingForSource) {
    mainSource(row,clip);
    row.learning = row.resumeWithSource === true;
    delete row.waitingForSource;
    delete row.resumeWithSource;
  } else {
    const focus = focusOf(row);
    row.studySource = {context:focus.context,url:focus.url};
    row.encounters = [...(row.encounters || []), {...clip, translation:row.translation, independent, at:now,
      ...(identity(clip.text) !== identity(row.text) ? {base:row.text} : {})}];
  }
}

function invalidateEncounters(state,row,now,source) {
  for (const e of row.reencounters || []) {
    if (source && !sameSource(source,e) && !(e.credit && sameSource(source,e.credit.question))) continue;
    if (e.credit && e.credit.revokedAt === undefined) amendEncounter(state,{senseId:row.id,id:e.id},now);
    e.invalidatedAt ??= now;
  }
}

function meaningRow(records, attempt) {
  const row = records.find(c => c.id === attempt.id);
  if (!row || !row.learning || row.pendingMeaning || row.due !== attempt.due || stageOf(row) !== attempt.stage ||
      !isRecognition(row, attempt.stage, attempt.lightweight === true)) bad("本题进度已更新，请重新打开练习。");
  return row;
}

function meaningChange(row, result, action, now) {
  if (!action || result.mode !== "fill" || result.result !== "correct" || meaningKey(result.answer) === meaningKey(result.translation)) return;
  const addedBy = action === "manual-add" ? "manual" : "ai";
  if (result.judgedBy !== addedBy || acceptedEntry(row, result.answer)) return;
  const entry = {text:result.answer, addedBy, at:now};
  if (action === "suppress") entry.revokedAt = now;
  row.acceptedMeanings = [...(row.acceptedMeanings || []), entry];
}

function captureMeaningMatches(row, translation) {
  if (!translation?.trim()) return true;
  const glosses = value => value.split(/[,，、;；\n]/u).map(meaningKey).filter(Boolean);
  const known = new Set([
    ...glosses(row.translation),
    ...(row.acceptedMeanings || []).filter(entry => entry.revokedAt === undefined).flatMap(entry => glosses(entry.text)),
  ]);
  return glosses(translation).some(gloss => known.has(gloss));
}

function saveFolioCapture(state, input, clip, now, pendingId, excludedId = pendingId) {
  const base = input.base === undefined ? "" : clean(input.base, 600, true);
  const question = typeof input.requestId === "string" && /^[a-z0-9-]{1,70}$/i.test(input.requestId)
    ? `browser-capture:${input.requestId}` : "capture";
  const recordExposure = row => {
    if (input.meaningShown !== true || input.independent === true) return;
    row.meaningExposures ??= [];
    if (question === "capture" || !row.meaningExposures.some(entry => entry.question === question))
      row.meaningExposures.push({at:now,question});
  };
  const terms = new Set([identity(clip.text), identity(base)]);
  const rows = state.records.filter(row => row.id !== excludedId && terms.has(identity(row.text)));
  for (const row of rows) {
    const source = [row, ...(row.encounters || [])].find(source => sameSource(source, clip));
    if (!source) continue;
    if (!row.pendingMeaning && (row.id === input.senseId ||
        (input.senseId === undefined && (!input.translation || identity(row.translation) === identity(input.translation))) ||
        (input.senseId === "new" && input.translation && identity(row.translation) === identity(input.translation)))) {
      if (clip.pageTranslation) source.pageTranslation = clip.pageTranslation;
      recordExposure(row);
      return { state: "duplicate", id: row.id };
    }
    if (row.pendingMeaning && input.deferMeaning === true) return { state: "pending", id: row.id };
  }

  const senses = rows.filter(row => !row.pendingMeaning);
  if (input.smartMerge === true && input.senseId === undefined && input.independent !== true &&
      senses.length === 1 && captureMeaningMatches(senses[0], input.translation)) {
    const target = senses[0];
    if ([target, ...(target.encounters || [])].some(source => sameSource(source, clip))) {
      recordExposure(target);
      return { state: "duplicate", id: target.id };
    }
    const attachedAt = target.waitingForSource ? null : now;
    attachSource(target, clip, false, now);
    recordExposure(target);
    return { state: "encounter", id: target.id, autoMerged: true, mergedTranslation: target.translation, attachedAt };
  }
  if (input.smartMerge === true && input.senseId === undefined && senses.length) {
    return {state:"choose", senses:senses.map(({id,text,translation,context}) => ({id,text,translation,context}))};
  }
  if (input.deferMeaning === true) {
    if (input.independent) bad("独立理解需要确认义项");
    const id = crypto.randomUUID();
    const row = record({ ...clip, id, translation: "", pendingMeaning: true, pendingSaveForLater:input.saveForLater === true,
      ...(base ? {pendingBase:base} : {}),
      kind: input.kind, articleTitle: clip.title || undefined, learning: false }, true);
    state.records.push({ ...row, created: now, due: 0 });
    return { state: "pending", id };
  }
  if (input.senseId === undefined && senses.length) return { state: "choose",
    senses: senses.map(({ id, text, translation, context }) => ({ id, text, translation, context })) };

  const target = senses.find(row => row.id === input.senseId);
  if (!target && input.senseId !== undefined && input.senseId !== "new") bad("义项已变化，请重新选择");
  if (target) {
    attachSource(target,clip,input.independent === true,now);
    recordExposure(target);
    return { state: "encounter", id: target.id, ...(input.saveForLater === true ? {savedForLater:true,due:target.due} : {}) };
  }
  if (input.independent) bad("独立理解需要已经收录的义项");
  const id = pendingId || crypto.randomUUID();
  const learning = input.saveForLater !== true;
  const row = record({ ...clip, id, translation: input.translation, kind: input.kind,
    articleTitle: clip.title || undefined, learning, encounters: [] }, true);
  state.records.push({ ...row, reading:{interval:0,remedial:false},
    ...(input.meaningShown !== false ? {meaningExposures:[{at:now,question}]} : {}),
    created: now, due: learning ? afterLocalDays(now, 1) : 0 });
  return { state: "created", id, ...(!learning ? {savedForLater:true} : {}) };
}

export class LearningStore {
  constructor(storage, bySense = false) {
    this.storage = storage;
    this.bySense = bySense;
    this.tail = Promise.resolve();
    this.masteredReviews = new Map();
  }
  async read() {
    await this.tail;
    return this.load();
  }
  async load() {
    const d = (await this.storage.get(KEY))[KEY];
    if (this.bySense) return d === undefined ? { version: 2, preferences: { ...defaults, ...reviewDefaults }, records: [], legacyRecords: [] } :
      validateFolioLibrary(d);
    if (d === undefined) return { version: 1, preferences: { ...defaults }, records: [] };
    if (!d || d.version !== 1 || !Array.isArray(d.records) || d.records.length > 3000)
      bad("学习库格式不兼容");
    return {
      version: 1,
      preferences: prefs(d.preferences),
      records: d.records.map(row => validateRow(row)),
    };
  }
  mutate(fn) {
    const result = this.tail.then(async () => {
      const d = await this.load();
      const out = fn(d);
      if (["choose","check-answer","refresh-question"].includes(out?.state)) return out;
      if (d.records.length > 3000 || JSON.stringify(d).length > (this.bySense ? 6000000 : 3000000))
        bad("学习库已满，请先导出并整理");
      await this.storage.set({ [KEY]: this.bySense ? validateFolioLibrary(d) : d });
      return out;
    });
    this.tail = result.catch(() => {});
    return result;
  }
  configure(patch) {
    return this.mutate(
      (d) => (d.preferences = prefs({ ...d.preferences, ...patch })),
    );
  }
  reminder(action, now = Date.now()) {
    return this.mutate(d => {
      const p = d.preferences;
      const queue = planDay(d.records, p.dailyLoad || 5, now, p.focusGoal, this.bySense,"",p).queue;
      const status = reminderStatus(p, queue.length > 0, now);
      if (action === "announce") {
        if (!status.ring) return false;
        p.announcedDate = localDate(now);
      } else if (action === "snooze") {
        p.snoozeUntil = now + 30 * 60000;
        delete p.announcedDate;
      } else if (action === "mute") {
        p.mutedDate = localDate(now);
        delete p.snoozeUntil;
      } else bad("未知提醒操作");
      return true;
    });
  }
  async record(raw) {
    if (!(await this.read()).preferences.enabled) return null;
    return this.mutate((d) => {
      if (!d.preferences.enabled) return null;
      const row = record(raw);
      const old = d.records.find((r) => r.id === row.id);
      if (old) {
        if (raw.learning === true) old.learning = true;
        old.translation = row.translation;
        if (row.kind) old.kind = row.kind;
        if (row.context) {
          delete old.pageTranslation;
          Object.assign(old, pageTranslationFields(row));
          old.context = row.context;
          old.url = row.url;
          delete old.articleId;
          delete old.articleTitle;
          if (row.articleId) old.articleId = row.articleId;
          if (row.articleTitle) old.articleTitle = row.articleTitle;
        } else if (row.url) old.url = row.url;
        return old;
      }
      d.records.push(row);
      return row;
    });
  }
  capture(input, now = Date.now()) {
    const clip = validateEncounter(input);
    if (this.bySense) return this.mutate(d => saveFolioCapture(d, input, clip, now));
    return this.mutate(d => {
      const id = identity(clip.text);
      const old = d.records.find(r => r.id === id);
      const translation = clean(input.translation || (input.independent && old?.translation), 12000, true);
      const sample = {...clip, translation, independent:input.independent === true, at:Date.now()};
      if (!old) {
        if (sample.independent) bad("首次收录需要释义");
        const row = record({...clip, translation, kind:input.kind,
          ...(clip.title ? {articleTitle:clip.title} : {}), learning:true, encounters:[]});
        d.records.push(row);
        return {state:"created"};
      }
      if (input.learning === true) old.learning = true;
      const existing = [old, ...(old.encounters || [])].find(e => e.url === clip.url && e.context === clip.context);
      if (existing) {
        if (clip.pageTranslation) existing.pageTranslation = clip.pageTranslation;
        return {state:"duplicate"};
      }
      recordReturn(old, sample, Date.now());
      if (!sample.independent) delete old.studySource;
      old.encounters = [...(old.encounters || []),sample].slice(-12);
      return {state:"encounter"};
    });
  }
  resolveMeaning(input, now = Date.now()) {
    if (!this.bySense) bad("当前学习库不支持待补释义");
    return this.mutate(d => {
      const pending = d.records.find(row => row.id === input.id && row.pendingMeaning);
      if (!pending) bad("这条待补释义已变更，请重新打开");
      if (input.expected !== undefined && JSON.stringify(pending) !== input.expected) return {state:"refresh-question"};
      const translation = clean(input.translation, 12000, true);
      const clip = validateEncounter({ ...pending, title: pending.articleTitle || "", type: "manual" });
      const result = saveFolioCapture(d, { translation, kind: pending.kind, senseId: input.senseId,
        base:pending.pendingBase, saveForLater:pending.pendingSaveForLater, smartMerge:input.smartMerge }, clip, now, pending.id);
      if (result.state === "created") d.records.at(-1).created = pending.created;
      if (result.state !== "choose" && result.state !== "pending") d.records = d.records.filter(row => row !== pending);
      return result;
    });
  }
  editMeaning(input, now = Date.now()) {
    if (!this.bySense) bad("当前学习库不支持编辑义项");
    return this.mutate(d => {
      const row = d.records.find(row => row.id === input.id && !row.pendingMeaning);
      if (!row) bad("这条义项已变更，请重新打开");
      if (input.expected !== undefined && JSON.stringify(row) !== input.expected) return {state:"refresh-question"};
      const translation = clean(input.translation,12000,true);
      if (input.retainAccepted !== true && meaningKey(row.translation) !== meaningKey(translation))
        for (const entry of row.acceptedMeanings || []) entry.revokedAt ??= now;
      row.translation = translation;
      for (const source of row.encounters || []) source.translation = row.translation;
      row.meaningExposures = [...(row.meaningExposures || []),{at:now,question:"edit"}];
      if (input.correctSense === true) {
        invalidateEncounters(d,row,now);
        invalidateExpression(row,now);
        for (const h of row.course?.history || []) if (h.meaning) h.meaning.invalidatedAt ??= now;
        if (row.course) row.course.stage = "recall";
        row.reading = {interval:0,remedial:false};
        row.due = afterLocalDays(now,1);
      }
      return row;
    });
  }
  moveSource(input, now = Date.now()) {
    if (!this.bySense) bad("当前学习库不支持调整出处归属。");
    return this.mutate(d => {
      const row = d.records.find(c => c.id === input.id && !c.pendingMeaning);
      const splitting = typeof input.newTranslation === "string";
      const target = d.records.find(c => c.id === input.targetId && !c.pendingMeaning);
      if (!row || (!splitting && (!target || target === row || identity(row.text) !== identity(target.text))))
        bad("请选择同一个写法的其他义项。");
      const sources = [row,...(row.encounters || [])];
      const chosen = sources.find(s => s.context && sameSource(s,input));
      if (!chosen || (splitting && input.expectedAt !== (chosen === row ? null : chosen.at)))
        bad("这条出处已变动，请重新打开表达库。");
      const original = {context:chosen.context,url:chosen.url};
      invalidateEncounters(d,row,now,original);
      invalidateExpression(row,now,original);
      for (const h of row.course?.history || []) {
        if (h.meaning && sameSource(h.meaning,original)) h.meaning.invalidatedAt ??= now;
      }
      const latest = row.course?.history.at(-1);
      if (latest?.meaning?.invalidatedAt === now && latest.meaning.before &&
          !(row.reencounters || []).some(e => e.credit && e.credit.revokedAt === undefined && e.credit.at >= latest.at)) {
        row.reading = {...latest.meaning.before.reading};
        row.due = latest.meaning.before.due;
        row.course.stage = row.reading.interval >= 14 ? "maintain" : "recall";
      }
      const excerpt = validateEncounter({...chosen,text:chosen.sourceText || chosen.text,title:chosen.title || chosen.articleTitle || ""});
      let targetId = target?.id;
      if (splitting) {
        const translation = clean(input.newTranslation, 12000);
        const result = saveFolioCapture(d, {
          translation, kind: row.kind, senseId: "new", deferMeaning: !translation,
          saveForLater: input.saveForLater === true, meaningShown: false,
        }, excerpt, now, undefined, row.id);
        targetId = result.id;
      } else if (![target,...(target.encounters || [])].some(s => sameSource(s,chosen))) {
        attachSource(target,excerpt,false,now);
      }
      if (!row.pastSources?.some(s => sameSource(s,original) && s.translation === chosen.translation))
        row.pastSources = [...(row.pastSources || []), {...excerpt,translation:chosen.translation,
          ...(identity(excerpt.text) !== identity(row.text) ? {base:row.text} : {})}];
      const remaining = sources.filter(s => s !== chosen);
      if (chosen === row) {
        const primary = remaining.find(s => !s.independent) || remaining[0];
        if (primary) mainSource(row,primary);
        else {
          mainSource(row,{context:"",url:""});
          row.waitingForSource = true;
          if (row.learning) row.resumeWithSource = true;
          row.learning = false;
        }
        row.encounters = remaining.filter(s => s !== primary);
      } else row.encounters = remaining.filter(s => s !== row);
      if (row.studySource && sameSource(row.studySource,original)) delete row.studySource;
      if (row.sourceReviews) row.sourceReviews = row.sourceReviews.filter(s => !sameSource(s,original));
      for (const issue of row.meaningIssues || []) if (sameSource(issue,original)) issue.resolvedAt ??= now;
      return splitting ? {id:row.id,targetId} : {id:row.id};
    });
  }
  acceptedMeaning(input, now = Date.now()) {
    if (!this.bySense) bad("当前学习库不支持管理可接受答案。");
    return this.mutate(d => {
      const row = d.records.find(c => c.id === input.id && !c.pendingMeaning);
      const text = clean(input.text, 2000, true);
      if (!row || !meaningKey(text)) bad("请选择义项并填写有效的释义。");
      const entry = acceptedEntry(row, text);
      if (input.action === "add") {
        if (entry?.revokedAt !== undefined) bad("此写法已撤销，请点「恢复」。");
        if (!entry && meaningKey(row.translation) !== meaningKey(text))
          row.acceptedMeanings = [...(row.acceptedMeanings || []), {text,at:now,addedBy:"manual"}];
      } else if (input.action === "revoke" && entry) entry.revokedAt ??= now;
      else if (input.action === "restore" && entry?.revokedAt !== undefined) {
        delete entry.revokedAt;
        entry.at = now;
      } else bad("可接受答案已变化，请刷新后重试。");
      return row;
    });
  }
  resolveMeaningIssue(input, now = Date.now()) {
    if (!this.bySense) bad("当前学习库不支持管理待检查题。");
    return this.mutate(d => {
      const row = d.records.find(c => c.id === input.id && !c.pendingMeaning);
      if (!row || !hasMeaningIssue(row, input)) bad("待检查题已变化，请重新打开表达库。");
      for (const issue of row.meaningIssues) if (sameSource(issue,input)) issue.resolvedAt ??= now;
      return row;
    });
  }
  showPrompt(input, now = Date.now()) {
    return this.mutate(state => {
      const row = state.records.find(c => c.id === input.id);
      if (!row || ![row,...(row.encounters || [])].some(s => s.context === input.context)) return;
      row.promptViews = (row.promptViews || []).filter(v => localDate(v.at) === localDate(now));
      const view = row.promptViews.find(v => v.context === input.context);
      if (view) Object.assign(view,{at:now,due:row.due});
      else row.promptViews.push({at:now,context:input.context,due:row.due});
    });
  }
  exposeMeaning(input, now = Date.now()) {
    return this.mutate(state => {
      const row = state.records.find(c => c.id === input.id && !c.pendingMeaning);
      if (!row || input.translation !== row.translation) return;
      if (!Number.isSafeInteger(input.at) || input.at < 0 || input.at > now || typeof input.question !== "string" || input.question.length > 150)
        bad("释义展示时间无效。");
      row.meaningExposures ??= [];
      if (!row.meaningExposures.some(e => e.at === input.at && e.question === input.question))
        row.meaningExposures.push({at:input.at,question:input.question});
    });
  }
  warmup(input, now = Date.now()) {
    if (!this.bySense) bad("当前学习库不支持新词热身。");
    return this.mutate(({records}) => {
      const at = input.at ?? now;
      if (!Number.isSafeInteger(at) || at < 0 || at > now) bad("热身时间无效。");
      const row = todayWarmup(records,at,true).find(card => card.id === input.id && card.created <= at);
      if (!row) return {state:"refresh-question"};
      const focus = focusOf(row);
      if (!sameSource(focus,input) || focus.translation !== input.translation ||
        row.meaningExposures?.some(entry => entry.question === "warmup" && entry.at === at))
        return {state:"refresh-question"};
      row.meaningExposures = [...(row.meaningExposures || []),{at,question:"warmup"}];
      return {state:"warmed"};
    });
  }
  flagReviewIssue(input, now = Date.now()) {
    if (!this.bySense) bad("当前学习库不支持认义题。");
    return this.mutate(({records}) => {
      const row = records.find(card => card.id === input.id && card.learning && !card.pendingMeaning);
      const focus = row && focusOf(row);
      if (!row || !sameSource(focus,input) || focus.translation !== input.translation || hasMeaningIssue(row,focus))
        return {state:"refresh-question"};
      row.meaningIssues = [...(row.meaningIssues || []),{context:focus.context,url:focus.url,translation:focus.translation,at:now}];
      return {state:"issue"};
    });
  }
  async masterReview({id,token}) {
    if (!this.bySense) bad("当前学习库不支持掌握标记。");
    const receipt = await this.mutate(({records}) => {
      const row = records.find(card => card.id === id && !card.pendingMeaning && !card.waitingForSource);
      if (token !== undefined) {
        const previous = this.masteredReviews.get(id);
        if (!row || row.learning || previous?.token !== token || previous.snapshot !== JSON.stringify(row))
          bad("义项状态已变更，请从表达库检查。");
        row.learning = true;
        return {id};
      }
      if (!row?.learning) bad("义项状态已变更，请重新打开练习。");
      row.learning = false;
      return {id,token:crypto.randomUUID(),snapshot:JSON.stringify(row)};
    });
    if (receipt.token) {
      this.masteredReviews.set(id,receipt);
      if (this.masteredReviews.size > 128) this.masteredReviews.delete(this.masteredReviews.keys().next().value);
    } else this.masteredReviews.delete(id);
    return {id,token:receipt.token};
  }
  dayOption(action, now = Date.now()) {
    return this.mutate(({preferences:p,records}) => {
      const date = localDate(now);
      if (action === "review") p.reviewOnlyDate = date;
      else if (action === "mixed") delete p.reviewOnlyDate;
      else if (action === "more") {
        const groups = p.groupDate === date ? p.extraGroups || 0 : 0;
        const limit = p.dailyLoad || 5;
        const plan = planDay(records,limit,now,p.focusGoal,true,"",p);
        if (plan.finished.length < limit*(groups+1)) bad("先完成当前组再追加。");
        p.groupDate = date;
        p.extraGroups = groups + 1;
      } else bad("未知日课设置。");
    });
  }
  meaning(attempt, now = Date.now()) {
    if (!this.bySense) bad("当前学习库不支持认义题。");
    return this.mutate(d => {
      const row = meaningRow(d.records, attempt);
      const focus = focusOf(row);
      if (!sameSource(focus,attempt) || focus.translation !== attempt.translation) return {state:"refresh-question"};
      const {finished,queue} = planDay(d.records,d.preferences.dailyLoad || 5,now,d.preferences.focusGoal,true,"",d.preferences);
      const retryAt = attempt.retryAt;
      const last = retryAt === undefined ? null : pendingFolioChecks([row], now)[0]?.course.history.at(-1);
      if (retryAt === undefined ? row.due > now || finished.some(c => c.id === row.id) ||
          !queue.some(c => c.id === row.id && !c.expressionTask && !c.sourceSupplement) :
          !last || last.at !== retryAt || !isRecognition(row, last.stage, attempt.lightweight === true)) bad("这道题已完成或今日计划已更新。");
      if (hasMeaningIssue(row, attempt)) bad("这道题已标为待检查。");
      if (attempt.result === "issue") {
        row.meaningIssues = [...(row.meaningIssues || []), {context:attempt.context,url:attempt.url,translation:attempt.translation,at:now}];
        return {state:"issue"};
      }
      if (attempt.mode === "choice" && hasEquivalentDistractor(row,attempt.translation,
          Array.isArray(attempt.choices) ? attempt.choices : [attempt.answer])) return {state:"refresh-question"};
      if (attempt.mode === "fill" && attempt.result !== "unknown") {
        const stamp = meaningAnswerStamp(row, clean(attempt.answer, 2000));
        if (stamp !== attempt.answerStamp && stamp?.startsWith("revoked:")) return {state:"check-answer", stamp};
      }
      const result = validateMeaningResult(row, attempt);
      if (attempt.answeredAt !== undefined) {
        if (!Number.isSafeInteger(attempt.answeredAt) || attempt.answeredAt < row.created || attempt.answeredAt > now) bad("作答时间无效。");
        result.answeredAt = attempt.answeredAt;
        const previous = (row.meaningExposures || []).filter(e => e.at <= attempt.answeredAt && e.question !== attempt.question);
        if (previous.length) result.previousExposureAt = previous.reduce((latest,e) => Math.max(latest,e.at),0);
      }
      if (attempt.guessed === true) {result.guessed = true; result.assisted = true;}
      const outcome = result.result !== "correct" ? "forgot" : result.assisted ? "hint" : "independent";
      meaningChange(row, result, attempt.answerChange, now);
      if (last) {
        const corrected = result.result === "correct";
        last.correction = {at:now, result:corrected ? "corrected" : "deferred", meaning:result};
        return {state:"correction", corrected, due:row.due, outcome};
      }
      result.before = {due:row.due,reading:{...(row.reading || {interval:0,remedial:false})}};
      const progress = finishStep(row, {...attempt,answer:"",outcome}, now, true, attempt.lightweight === true);
      advanceReading(row,outcome,now);
      row.course.stage = row.reading.interval >= 14 ? "maintain" : "recall";
      progress.stage = row.course.stage;
      progress.due = row.due;
      row.course.history.at(-1).meaning = result;
      return {state:"saved", ...progress};
    });
  }
  replay(attempt, now = Date.now()) {
    return this.mutate(d => {
      const row = d.records.find(c => c.id === attempt.id);
      if (!row) bad("这个词已从学习库移除。");
      finishReplay(row,attempt,now,this.bySense);
    });
  }
  sourceLesson(attempt, now = Date.now()) {
    if (!this.bySense) bad("当前学习库不支持来源补练。");
    return this.mutate(d => {
      const plan = planDay(d.records,d.preferences.dailyLoad || 5,now,d.preferences.focusGoal,true,"",d.preferences);
      const selected = plan.queue.find(c => c.id === attempt.id)?.sourceSupplement;
      if (!selected || !sameSource(selected,attempt) || selected.mode !== attempt.mode ||
          selected.due !== attempt.due || selected.at !== attempt.at) bad("来源补练已变化，请重新打开日课。");
      const row = d.records.find(c => c.id === attempt.id);
      finishReplay(row,attempt,now,true,true);
      return {due:row.due};
    });
  }
  wordCheck(attempt, now = Date.now()) {
    return this.mutate(d => {
      const row = pendingWordChecks(d.records, now).find(c => c.id === attempt.id);
      const last = row?.course.history.at(-1);
      if (!row || last.at !== attempt.at || focusOf(row).context !== attempt.context)
        bad("这次回练已结束或原句已变，请重新打开。");
      if (attempt.result !== "deferred" && !(attempt.result === "spelled" && sameEnglish(attempt.answer,row.text)))
        bad("拼写与收录的英文不一致。");
      last.wordCheck = attempt.result;
    });
  }
  lesson(attempt, now = Date.now()) {
    return this.mutate(d => {
      const row = d.records.find(c => c.id === attempt.id);
      const limit = d.preferences.dailyLoad || 5;
      const {finished,queue} = planDay(d.records,limit,now,d.preferences.focusGoal,this.bySense,"",d.preferences);
      if ((attempt.date !== undefined && attempt.date !== localDate(now)) || !row || (this.bySense ? !queue.some(c => c.id === row.id && !c.expressionTask && !c.sourceSupplement) : finished.length >= limit) || finished.some(c => c.id === row.id))
        bad("本题已完成或今日计划已更新，请重新进入。");
      return finishStep(row, attempt, now, this.bySense);
    });
  }
  correction(attempt, now = Date.now()) {
    if (!this.bySense) bad("当前学习库不支持当天回练。");
    return this.mutate(d => {
      const row = pendingFolioChecks(d.records, now).find(c => c.id === attempt.id);
      const last = row?.course.history.at(-1);
      if (!last || last.at !== attempt.retryAt || row.due !== attempt.due || isRecognition(row,last.stage))
        bad("这次回练已结束或题目已更新，请重新打开。");
      finishStep({...row,due:now}, {...attempt,due:now}, now, true);
      const corrected = attempt.outcome === "independent";
      last.correction = {at:now,result:corrected ? "corrected" : "deferred"};
      return {corrected};
    });
  }
  saveMemo(id, fields) {
    if (!fields || typeof fields !== "object" || Array.isArray(fields) || !Object.keys(fields).length)
      bad("请选择要保存的记忆笔记");
    const patch = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, memoField(key, value)]));
    return this.mutate(d => {
      const card = d.records.find(r => r.id === id);
      if (!card) bad("学习条目不存在");
      card.memo = { ...card.memo, ...patch };
    });
  }
  update(id, action) {
    return this.mutate((d) => {
      const r = d.records.find((r) => r.id === id);
      if (!r) bad("学习条目不存在");
      if (action === "delete") d.records = d.records.filter((r) => r !== r);
      else if (action === "learn" && !r.pendingMeaning && !r.waitingForSource) {r.learning = true; if (this.bySense && r.due === 0) r.due = afterLocalDays(Date.now(),1);}
      else if (action === "archive") r.learning = false;
      else bad("未知学习操作");
      return r;
    });
  }
  review(id, rating, now = Date.now()) {
    return this.mutate((d) => {
      const r = d.records.find((r) => r.id === id);
      if (!r || !r.learning) bad("学习条目不存在");
      if (rating === "skip") return r;
      if (rating === "remember") {
        r.remembered++;
        r.step = Math.min(5, r.step + 1);
      } else if (rating === "forget") {
        r.forgotten++;
        r.step = 0;
      } else bad("复习反馈无效");
      r.due = now + [1, 1, 3, 7, 14, 30][r.step] * 86400000;
      return r;
    });
  }
  import(data) {
    if (this.bySense) return this.importFolio(data);
    if (
      !data ||
      data.version !== 1 ||
      !Array.isArray(data.records) ||
      data.records.length > 3000
    )
      bad("不支持的学习文件");
    const rows = data.records.map(row => validateRow(row));
    return this.mutate((d) => {
      const before = d.records.length;
      for (const row of rows)
        if (!d.records.some((r) => r.id === row.id)) d.records.push(row);
      return { added: d.records.length - before, total: d.records.length };
    });
  }
  importFolio(data, choices = {}) {
    const source = data?.version === 1 ? migrateFolioLibrary(data) : validateFolioLibrary(data);
    return this.mutate(state => {
      const before = state.records.length;
      let sources = 0, confirmed = 0;
      if (!before && !state.legacyRecords.length) Object.assign(state, source);
      else {
        const conflicts = [];
        const local = [...state.records];
        for (const [index,row] of source.records.entries()) {
          const key = String(index);
          const candidates = local.filter(other => identity(other.text) === identity(row.text) && other.pendingMeaning === row.pendingMeaning);
          const matches = candidates.filter(other => other.translation === row.translation && [other,...(other.encounters || [])].some(s => sameSource(s,row)));
          let existing = candidates.find(other => other.id === row.id) ?? (matches.length === 1 ? matches[0] : undefined);
          if (!existing && !row.pendingMeaning && candidates.length) {
            const choice = choices[key];
            existing = candidates.find(other => other.id === choice);
            if (choice === "skip") { confirmed++; continue; }
            if (!existing && choice !== "new") {
              conflicts.push({key,text:row.text,translation:row.translation,context:row.context,
                senses:candidates.map(({id,translation,context}) => ({id,translation,context}))});
              continue;
            }
            confirmed++;
          }
          if (existing) {
            for (const excerpt of [row, ...(row.encounters || [])]) {
              if (!existing.pendingMeaning && excerpt.context &&
                ![existing, ...(existing.encounters || [])].some(other => sameSource(other, excerpt))) {
                const clip = validateEncounter({...excerpt,text:excerpt.sourceText || excerpt.text,title:excerpt.title || excerpt.articleTitle || ""});
                attachSource(existing,clip,false,excerpt.at ?? row.created);
                sources++;
              }
            }
          } else state.records.push(state.records.some(other => other.id === row.id) ? {...row,id:crypto.randomUUID()} : row);
        }
        if (conflicts.length) return {state:"choose",conflicts};
        for (const row of source.legacyRecords)
          if (!state.legacyRecords.some(other => JSON.stringify(other) === JSON.stringify(row))) state.legacyRecords.push(row);
      }
      const checked = validateFolioLibrary(state);
      Object.assign(state, checked);
      return {state:"imported", added:state.records.length-before,total:state.records.length,sources,confirmed};
    });
  }
  clear() {
    return this.mutate((d) => {
      d.records = [];
      delete d.expressionComparisons;
      return {};
    });
  }
}
