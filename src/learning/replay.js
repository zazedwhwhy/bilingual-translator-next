import { afterLocalDays, focusOf, sameEnglish } from "./course.js";
import { videoStamp } from "./encounter.js";

export const replayModes = ["read","listen","spell"];
export function replayFields(raw) {
  const pointer = raw.studySource;
  if (pointer && (typeof pointer.url !== "string" || pointer.url.length > 4096 || typeof pointer.context !== "string" || pointer.context.length > 6000))
    throw Error("待练的来源原句无效。");
  const fields = pointer ? {studySource:{context:pointer.context,url:pointer.url}} : {};
  if (raw.sourceReadings !== undefined) {
    if (!Array.isArray(raw.sourceReadings) || !raw.sourceReadings.every(r => r && Number.isSafeInteger(r.at) &&
        r.at >= 0 && typeof r.url === "string" && r.url.length <= 4096)) throw Error("重读记录无效。");
    fields.sourceReadings = raw.sourceReadings.map(({at,url}) => ({at,url}));
  }
  if (raw.sourceReviews !== undefined) {
    if (!Array.isArray(raw.sourceReviews) || raw.sourceReviews.length > 9003 || !raw.sourceReviews.every(r =>
      r && replayModes.includes(r.mode) && Number.isSafeInteger(r.at) && r.at >= 0 && Number.isSafeInteger(r.due) && r.due >= 0 &&
      typeof r.context === "string" && r.context.length <= 6000 && typeof r.url === "string" && r.url.length <= 4096))
      throw Error("来源补练安排无效。");
    fields.sourceReviews = raw.sourceReviews.map(({context,url,mode,at,due})=>({context,url,mode,at,due}));
  }
  if (raw.replays === undefined) return fields;
  if (!Array.isArray(raw.replays) || raw.replays.length > 100000 || !raw.replays.every(r =>
    r && replayModes.includes(r.mode) && ["solo","help"].includes(r.result) &&
    Number.isSafeInteger(r.at) && r.at >= 0 && typeof r.context === "string" && r.context.length <= 6000 &&
    typeof r.url === "string" && r.url.length <= 4096))
    throw Error("来源复盘记录无效。");
  return {...fields,replays:raw.replays.map(({mode,result,at,context,url,planned})=>({mode,result,at,context,url,...(planned === true ? {planned} : {})}))};
}

export function replaySamples(row) {
  return [{context:row.context,url:row.url,title:row.articleTitle || "",translation:row.translation,videoRange:row.videoRange},
    ...(row.encounters || []).filter(e=>!e.independent)].filter(e=>e.url && e.context);
}
export function forSource(row,f = focusOf(row)) {
  return (row.replays || []).filter(e=>e.url === f.url && e.context === f.context);
}

const sameReplay = (left, right) => left.context === right.context && left.url === right.url && left.mode === right.mode;

export function finishReplay(row, attempt, now, bySense = false, planned = false) {
  const f = replaySamples(row).find(e=>e.url === attempt.url && e.context === attempt.context);
  const {mode,result} = attempt;
  if (!replayModes.includes(mode) || !["solo","help"].includes(result) ||
      !f || f.translation !== attempt.meaning ||
      (!planned && (forSource(row,f).at(-1)?.at ?? null) !== attempt.previous) ||
      (mode === "listen" && (!f.url || !videoStamp(f.url))) ||
      (mode === "spell" && result === "solo" && !sameEnglish(attempt.answer,row.text)))
    throw Error("复盘题目或答案已变化，请重新打开本次来源。");
  row.replays = [...(row.replays || []),{mode,result,at:now,context:f.context,url:f.url,...(planned ? {planned:true} : {})}];
  if (!bySense) row.replays = row.replays.slice(-12);
  if (bySense) {
    if (planned) row.sourceReviews = row.sourceReviews.filter(r => !sameReplay(r,attempt));
    if (result === "help" && !row.sourceReviews?.some(r => sameReplay(r,attempt)))
      row.sourceReviews = [...(row.sourceReviews || []), {context:f.context,url:f.url,mode,at:now,due:afterLocalDays(now,1)}];
  } else if (result === "help") {
    row.studySource = {context:f.context,url:f.url};
    row.learning = true;
    row.course = {stage:mode === "read" ? "recall" : "rebuild",history:row.course?.history || []};
    row.due = Math.min(now,row.due);
  }
}
