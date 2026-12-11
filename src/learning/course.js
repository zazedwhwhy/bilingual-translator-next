// State and scheduling shared by the desktop lesson, the library and the browser probe.
import { videoStamp } from "./encounter.js";
import { hasMeaningIssue, isRecognition, recognitionHistoryFields } from "./recognition.js";
import { dailyExpressionEntry, expressionQuestion, hasPendingExpression } from "./expression.js";
export const stages = ["recall", "rebuild", "apply", "maintain"];
export const stageNames = {recall:"读懂原句", rebuild:"想起英文", apply:"用在生活里", maintain:"回到真实语境"};
const outcomes = ["independent", "hint", "forgot"];
const sourceAccessModes = ["saved", "opened"];
const day = 86400000;

export function localDate(at = Date.now()) {
  const d = new Date(at);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
}

export function afterLocalDays(at, days) {
  const date = new Date(at);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return +date;
}

function reviewPriority(row, now) {
  const last = row.course?.history.at(-1);
  const interval = last ? Math.max(day, row.due - last.at) : day;
  const support = last?.outcome === "forgot" ? 2 : last?.outcome === "hint" ? 1 : 0;
  return support + (now - row.due) / interval;
}

export function queueReason(queue, now = Date.now()) {
  if (!queue.length) return "";
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const recent = queue.filter(c => {
    const last = c.course?.history.at(-1);
    return last && localDate(last.at) === localDate(+yesterday);
  }).length;
  if (recent) return "昨天练过的 " + recent + " 条到期了，先试着回想。";
  if (queue[0].course?.history.at(-1)?.outcome === "forgot") return "上次没想起来的表达，今天从原句再试一次。";
  const review = queue.filter(c => c.course || c.remembered || c.forgotten).length;
  return review ? "今天有 " + review + " 条到期复习，先回想，再核对。" : "从你最近收录的英语里，挑一句开始回想。";
}

export function weekProgress(records, target, now = Date.now()) {
  const start = new Date(now);
  start.setHours(0,0,0,0);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const days = Array.from({length:7}, (_,i) => {
    const d = new Date(start); d.setDate(d.getDate()+i);
    return {date:localDate(+d), studied:false};
  });
  const inWeek = at => Number.isSafeInteger(at) && at >= +start && at <= now;
  const studied = new Set(), recalled = new Set(), transfers = new Set();
  for (const row of records) {
    for (const replay of row.replays || []) if (replay.planned && inWeek(replay.at)) studied.add(localDate(replay.at));
    const history = row.course?.history || [];
    for (const e of history) {
      if (!inWeek(e.at)) continue;
      studied.add(localDate(e.at));
      if (e.outcome === "independent" && e.stage !== "recall" &&
          history.some(prior => prior.at < e.at && localDate(prior.at) !== localDate(e.at))) recalled.add(row.id);
    }
    const contexts = new Set([row.context.trim()]);
    for (const e of row.encounters || []) {
      const context = e.context.trim();
      if (e.independent && inWeek(e.at) && !contexts.has(context)) transfers.add(row.id);
      contexts.add(context);
    }
  }
  for (const d of days) d.studied = studied.has(d.date);
  return {days, count:studied.size, target, recalled:recalled.size, transfers:transfers.size};
}

export function learningWeek(records, now = Date.now()) {
  const monday = new Date(now);
  monday.setHours(0,0,0,0);
  monday.setDate(monday.getDate() - (monday.getDay()+6)%7);
  const inWeek = at => at >= +monday && at <= now;
  let count = 0;
  const first = [], retained = [], transfers = [];
  const days = new Set();
  for (const row of records) {
    let priorRecall = false, currentRecall;
    const history = row.course?.history || [];
    for (const h of history) {
      if (inWeek(h.at)) {count++; days.add(localDate(h.at));}
      const m = h.meaning;
      if (m?.invalidatedAt !== undefined || h.outcome !== "independent" || m?.mode !== "fill" || m.result !== "correct" ||
          m.assisted || m.guessed || !Number.isSafeInteger(m.previousExposureAt) || !Number.isSafeInteger(m.answeredAt) ||
          m.answeredAt - m.previousExposureAt < day) continue;
      if (h.at < +monday) priorRecall = true;
      else if (inWeek(h.at)) currentRecall = {id:row.id,text:row.text,context:m.context,url:m.url,at:h.at,answer:m.answer};
    }
    if (currentRecall) (priorRecall ? retained : first).push(currentRecall);
    for (const e of row.replays || []) if (inWeek(e.at)) {count++; days.add(localDate(e.at));}
    for (const e of row.expression?.attempts || []) if (inWeek(e.confirmedAt)) {count++; days.add(localDate(e.confirmedAt));}
    for (const e of row.reencounters || []) {
      if (e.credit && e.credit.revokedAt === undefined && inWeek(e.credit.at) && !history.some(h => localDate(h.at) === e.credit.date)) {
        count++; days.add(localDate(e.credit.at));
      }
      if (e.invalidatedAt === undefined && inWeek(e.at) && e.assessment === "independent" && e.crossArticle)
        transfers.push({id:row.id,text:row.text,context:e.context,url:e.url,at:e.at,credited:!!e.credit && e.credit.revokedAt === undefined});
    }
  }
  return {first,retained,transfers,count,days};
}

export function focusOf(row) {
  // A learner’s unverified reading in a fresh context is evidence, never an answer key.
  const selected = row.studySource && [row,...(row.encounters || [])].find(e =>
    !e.independent && e.context === row.studySource.context && e.url === row.studySource.url);
  let preferred;
  if (row.reading && !row.sourceSupplement) {
    const reliable = [row,...(row.encounters || []).filter(e => !e.independent)]
      .filter(e => e.context?.trim() && e.contextStatus !== "incomplete" && !hasMeaningIssue(row,e));
    const used = (row.course?.history || []).map(e => e.meaning).filter(Boolean);
    const last = used.at(-1);
    const matches = (a,b) => a.context === b.context && a.url === b.url;
    preferred = (row.reading.remedial && last && reliable.find(e => matches(e,last))) ||
      reliable.find(e => !used.some(m => matches(m,e))) || reliable[0];
  }
  const sample = (row.sourceSupplement ? selected : preferred) || selected || row.encounters?.filter(e => !e.independent).at(-1) || row;
  return {...(sample.contextBefore ? {contextBefore:sample.contextBefore} : {}), ...(sample.contextAfter ? {contextAfter:sample.contextAfter} : {}), ...(sample.contextBeforeHint ? {contextBeforeHint:true} : {}), ...(sample.contextAfterHint ? {contextAfterHint:true} : {}),
    ...(sample.contextStatus ? {contextStatus:sample.contextStatus} : {}), ...(sample.videoRange ? {videoRange:sample.videoRange} : {}), context: sample.context || row.text, url: sample.url, title: sample.title || (sample === row ? row.articleTitle : "") || "",
    translation: sample.translation, pageTranslation: sample.pageTranslation};
}
export function advanceReading(row, outcome, now, qualifies = true) {
  const old = row.reading || {interval:0, remedial:false};
  let interval = old.interval, remedial = outcome !== "independent";
  let last14At = !qualifies && !remedial && interval === 14 ? old.last14At : undefined;
  if (!remedial) {
    if (old.remedial) interval = interval >= 30 ? 14 : interval >= 14 ? 7 : 3;
    else if (interval < 14) interval = interval < 3 ? 3 : interval < 7 ? 7 : 14;
    else if (interval === 14 && qualifies) {
      if (old.last14At !== undefined && now - old.last14At >= 14 * day) interval = 30;
      else last14At = old.last14At ?? now;
    }
  }
  row.reading = {interval, remedial, ...(last14At !== undefined ? {last14At} : {})};
  row.due = afterLocalDays(now, remedial ? 1 : interval);
}

export function stageOf(row) {
  return row.course?.stage || (row.step > 0 && !row.reading ? "rebuild" : "recall");
}
export function courseFields(raw) {
  if (raw.course === undefined) return {};
  const c = raw.course;
  if (!c || !stages.includes(c.stage) || !Array.isArray(c.history) || c.history.length > 100000 ||
      !c.history.every(e => e && Number.isSafeInteger(e.at) && e.at >= 0 && stages.includes(e.stage) && outcomes.includes(e.outcome) &&
        (e.wordCheck === undefined || (e.outcome !== "independent" && ["spelled","deferred"].includes(e.wordCheck)))))
    throw Error("学习路径记录损坏。");
  return {course:{stage:c.stage, history:c.history.map(e => {
    const {at,stage,outcome,wordCheck,sourceAccess} = e;
    if (sourceAccess !== undefined && (stage !== "maintain" || !sourceAccessModes.includes(sourceAccess)))
      throw Error("原句回顾记录无效。");
    return {at,stage,outcome,...(wordCheck ? {wordCheck} : {}),...(sourceAccess ? {sourceAccess} : {}), ...recognitionHistoryFields(e)};
  })}};
}
export function pendingWordChecks(records, now = Date.now()) {
  const date = localDate(now);
  return records.filter(row => {
    const last = row.course?.history.at(-1);
    const word = row.kind ? row.kind === "词汇" : !/\s/.test(row.text.trim());
    return word && row.learning && last && last.outcome !== "independent" && !last.wordCheck &&
      localDate(last.at) === date && !row.encounters?.some(e => !e.independent && e.at > last.at);
  }).sort((a,b) => a.course.history.at(-1).at - b.course.history.at(-1).at);
}
export function pendingFolioChecks(records, now = Date.now()) {
  const date = localDate(now);
  return records.filter(row => {
    const last = row.course?.history.at(-1);
    return row.learning && last && last.outcome !== "independent" && !last.correction && !last.wordCheck &&
      localDate(last.at) === date && !((last.meaning || isRecognition(row,last.stage)) && hasMeaningIssue(row,focusOf(row)));
  }).sort((a,b) => a.course.history.at(-1).at - b.course.history.at(-1).at);
}
export function needsMeaningCheck(row) {
  return isRecognition(row, stageOf(row),true) && hasMeaningIssue(row, focusOf(row));
}

export function studyEntryForDate(row, date) {
  const main = row.course?.history.findLast(entry => localDate(entry.at) === date);
  if (main) return main;
  const credit = row.reencounters?.find(e => e.credit?.date === date && e.credit.revokedAt === undefined);
  if (credit) return {at:credit.credit.at,outcome:"independent",webCredit:true};
  const expression = dailyExpressionEntry(row,date);
  if (expression) return expression;
  const extra = row.replays?.findLast(entry => entry.planned && localDate(entry.at) === date);
  return extra && {at:extra.at,outcome:extra.result === "solo" ? "independent" : "hint",sourceMode:extra.mode};
}

export function todayWarmup(records, now = Date.now()) {
  const date = localDate(now);
  return records.filter(row => row.learning && !row.pendingMeaning && !row.waitingForSource && localDate(row.created) === date &&
    !row.course?.history.length && !studyEntryForDate(row,date) && !hasMeaningIssue(row,focusOf(row)) &&
    !row.meaningExposures?.some(entry => entry.question === "warmup" && localDate(entry.at) === date));
}

function dailyCandidate(row, now, bySense) {
  const readingDue = row.due <= now && !(bySense && (needsMeaningCheck(row) || focusOf(row).contextStatus === "incomplete" || !row.context?.trim()));
  if (bySense && row.expression?.enabled && row.expression.due <= now && !hasPendingExpression(row) && expressionQuestion(row)) {
    const last = row.expression.attempts.findLast(e => e.planned);
    if (!readingDue || !last || last.confirmedAt < row.due) return {...row,expressionTask:true};
  }
  if (readingDue) return row;
  if (!bySense || !row.sourceReviews?.length) return;
  const sources = [row,...(row.encounters || []).filter(e => !e.independent)];
  const sourceSupplement = row.sourceReviews.filter(review => review.due <= now && !hasMeaningIssue(row,review) && sources.some(s => s.contextStatus !== "incomplete" &&
    s.context === review.context && s.url === review.url)).sort((a,b) => a.due-b.due || a.at-b.at)[0];
  if (sourceSupplement) return {...row,due:sourceSupplement.due,studySource:sourceSupplement,sourceSupplement};
}
export function independentElsewhere(row) {
  const encounters = row.encounters || [];
  const lastHelp = encounters.findLastIndex(e => !e.independent);
  const base = lastHelp >= 0 ? encounters[lastHelp] : row;
  return encounters.slice(lastHelp + 1).some(e => e.independent && e.context.trim() !== base.context.trim());
}
export function planDay(records, limit, now = Date.now(), goal = "mixed", bySense = false, pinId = "", preferences = {}) {
  function goalRank(row) {
    if (goal === "mixed") return 0;
    const {url} = focusOf(row);
    return (!!url && !!videoStamp(url)) === (goal === "listening") ? 0 : 1;
  }
  const start = new Date(now);
  start.setHours(0,0,0,0);
  const midnight = new Date(start);
  midnight.setDate(midnight.getDate() + 1);
  const finished = records.filter(c => bySense ? studyEntryForDate(c,localDate(now)) : c.course?.history.some(e => e.at >= +start && e.at < +midnight));
  const already = new Set(finished.map(c => c.id));
  const seenSentences = new Set();
  if (bySense) for (const c of records) {
    for (const v of c.promptViews || []) if (localDate(v.at) === localDate(now)) seenSentences.add(v.context);
  }
  const eligible = records.filter(c => c.learning && !c.pendingMeaning && !already.has(c.id))
    .map(c => dailyCandidate(c,now,bySense)).filter(c => c &&
      !(c.expressionTask && c.expression.phase !== "scene" && seenSentences.has(expressionQuestion(c)?.context)));
  const date = localDate(now);
  const groupSize = limit;
  if (preferences.groupDate === date) limit *= 1 + (preferences.extraGroups || 0);
  const onlyReview = preferences.reviewOnlyDate === date;
  const isNew = c => !c.expressionTask && !c.sourceSupplement && !c.course && !c.remembered && !c.forgotten;
  const availableToday = onlyReview ? eligible.filter(c => !isNew(c)) : eligible;
  let pin;
  if (bySense && finished.length < limit) {
    pin = availableToday.find(c => c.id === pinId);
    if (!pin) {
      let latest = -1;
      for (const c of availableToday) for (const v of c.promptViews || []) {
        if (v.at > latest && localDate(v.at) === date && c.due === v.due && !c.expressionTask) {
          pin = c;
          latest = v.at;
        }
      }
    }
  }
  const available = pin ? availableToday.filter(c => c !== pin) : availableToday;
  const earliest = (a,b) => a.due-b.due || a.created-b.created || goalRank(a)-goalRank(b);
  const newCards = available.filter(isNew)
    .sort(bySense ? earliest : (a,b) => goalRank(a)-goalRank(b) || b.created - a.created);
  const fresh = new Set(newCards);
  const difficulty = c => c.reading?.remedial || ["hint","forgot"].includes(c.course?.history.at(-1)?.outcome) ? 1 : 0;
  const ranked = (a,b) => Number(!!a.sourceSupplement)-Number(!!b.sourceSupplement) || difficulty(b)-difficulty(a) || earliest(a,b);
  const reviews = available.filter(c => !fresh.has(c)).sort(bySense ? ranked : (a,b) =>
    reviewPriority(b,now)-reviewPriority(a,now) ||
    goalRank(a)-goalRank(b) || a.due-b.due);
  const slots = Math.max(0,limit-finished.length-(pin ? 1 : 0));
  const newQuota = bySense && groupSize >= 10 && !onlyReview ? Math.ceil(limit / 4) : 0;
  const introductions = finished.filter(c => c.course?.history.length === 1 && c.course.history[0].stage === "recall").length;
  const reserved = Math.min(slots,newCards.length,Math.max(0,newQuota-introductions-Number(!!pin && isNew(pin))));
  const queue = reviews.slice(0, slots-reserved);
  // Keep the promised new card even after earlier reviews consume all but one slot.
  const introducedToday = (pin && isNew(pin)) || finished.some(c => c.course?.history.length === 1 && c.course.history[0].stage === "recall" && localDate(c.course.history[0].at) === localDate(now));
  if (!onlyReview && slots && limit > 1 && !introducedToday && queue.length === slots && newCards.length) queue.pop();
  if (!onlyReview) queue.push(...newCards.slice(0, slots - queue.length));
  if (bySense) {
    queue.sort(ranked);
    // Move a cloze before another question that would show its complete sentence.
    for (const c of [...queue].filter(c => c.expressionTask && c.expression.phase !== "scene")) {
      const index = queue.indexOf(c);
      const original = expressionQuestion(c)?.context;
      const prior = queue.slice(0,index).find(other => !other.expressionTask && focusOf(other).context === original);
      if (prior) {queue.splice(index,1); queue.splice(queue.indexOf(prior),0,c);}
    }
  }
  if (pin) queue.unshift(pin);
  return {queue, finished, midnight:+midnight};
}

export function planFolioDay(records, limit, now = Date.now(), goal = "mixed", pinId = "", preferences = {}) {
  return planDay(records, limit, now, goal, true, pinId, preferences);
}
const normalize = s => s.normalize("NFKC").toLowerCase().replace(/[‘’]/g, "'")
  .replace(/[^\p{L}\p{N}']+/gu," ").trim();

export function sameEnglish(written, expected) {
  return typeof written === "string" && normalize(written) !== "" && normalize(written) === normalize(expected);
}

export function usesTarget(sentence, term) {
  const words = normalize(sentence);
  return (" " + words + " ").includes(" " + normalize(term) + " ");
}

export function finishStep(row, attempt, now, bySense = false, recognition = false) {
  const stage = stageOf(row), focus = focusOf(row), outcome = attempt.outcome;
  if (!row.learning || row.pendingMeaning || row.due > now || !outcomes.includes(outcome) || stage !== attempt.stage ||
      row.due !== attempt.due || focus.context !== attempt.context || focus.url !== attempt.url ||
      (attempt.translation !== undefined && attempt.translation !== focus.translation))
    throw Error("这张卡的进度或语境已更新，请重新打开今日学习。");
  const text = (typeof attempt.answer === "string" ? attempt.answer : "").trim();
  if (text.length > 2000) throw Error("回答过长。");
  if (!recognition && stage === "rebuild" && outcome === "independent" && !sameEnglish(text,row.text))
    throw Error("请先核对收录的英文写法。");
  if (!recognition && stage === "apply" && outcome !== "forgot") {
    if ((text.match(/[a-z]+/gi) || []).length < 2 || text.length > 1600 || sameEnglish(text,focus.context))
      throw Error("请写一句用于自己生活的新英文，再对照原句。");
    if (!usesTarget(text,row.text) && attempt.variant !== true) throw Error("请核对句中使用的词形或句式。");
    row.memo = {...row.memo, sentence:text};
  }
  const next = outcome === "independent" ? stages[Math.min(stages.length - 1, stages.indexOf(stage) + 1)] :
    outcome === "forgot" && !bySense ? "recall" : stage;
  const sourceAccess = bySense && stage === "maintain" ? attempt.sourceAccess ?? "saved" : undefined;
  if (sourceAccess !== undefined && !sourceAccessModes.includes(sourceAccess)) throw Error("原句回顾方式无效。");
  const history = [...(row.course?.history || []), {at:now,stage,outcome,...(sourceAccess ? {sourceAccess} : {})}];
  if (!bySense && history.length > 24) history.splice(0, history.length-24);
  row.course = {stage:next,history};
  if (outcome === "independent") { row.remembered++; row.step = Math.min(5,row.step + 1); }
  else { if (outcome === "forgot") row.forgotten++; row.step = 0; }
  const interval = outcome !== "independent" ? 1 :
    {recall:1, rebuild:3, apply:7, maintain:!bySense && independentElsewhere(row) ? 30 : 14}[stage];
  row.due = bySense ? afterLocalDays(now, interval) : now + interval * day;
  return {stage:next, due:row.due, outcome};
}

export function recordReturn(row, sample, now) {
  if (sample.independent && row.context !== sample.context) {
    if (stageOf(row) === "maintain") row.due = Math.max(row.due, now + 14 * day);
  } else if (!sample.independent && sample.context !== focusOf(row).context) {
    row.course = {stage:"recall", history:row.course?.history || []};
    row.due = Math.min(row.due, now);
  }
}
