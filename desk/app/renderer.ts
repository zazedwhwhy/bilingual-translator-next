import { deck, levels, sketchPad, wordParts } from "./practice.ts";
import { challenges, chunks, compareDictation, materials, shuffle } from "./challenges.ts";
import type { Challenge, Material } from "./challenges.ts";
import { learningWeek, afterLocalDays, focusOf, independentElsewhere, localDate, needsMeaningCheck, pendingFolioChecks, planFolioDay, queueReason, weekProgress, stageNames, stageOf, stages, sameEnglish, studyEntryForDate, todayWarmup, usesTarget } from "../../src/learning/course.js";
import { hasEquivalentDistractor, isRecognition, matchesMeaning, meaningAnswerStamp, meaningChoices, meaningKey, meaningPart } from "../../src/learning/recognition.js";
import { defaultReminder, reminderStatus } from "../../src/learning/reminder.js";
import type { CoachTask } from "./daily-coach.ts";
import { applyMeaningJudge, clearLessonDraft, lessonQuestion, restoreLesson, resumeLesson, saveLessonDraft, setPracticeFeedback, submissionOutcome } from "./lesson-draft.ts";
import type { LessonDraft, LessonDrafts, RecognitionDraft } from "./lesson-draft.ts";
import { cloze, ranges, termPattern } from "./model.ts";
import { modeNames, sourceGroups } from "./source-round.ts";
import type { SourceGroup, SourceItem } from "./source-round.ts";
import type { ReplayMode } from "./model.ts";
import type { Card, Stage, Outcome, PageTranslation, MeaningMode, MeaningFeedback, MeaningSource, PracticeFeedback, SourceReview, WrittenMeaningFeedback } from "./model.ts";
import type { ExpressionComparison } from "./model.ts";
import { ipcErrorMessage, type Provider, type StartupStatus } from "./api.ts";
import type { CaptureOptions } from "./capture-settings.ts";
import type { FillProgress } from "./capture-meanings.ts";
import {reviewGloss} from "./distractors.ts";
import {advanceReview, startReviewSession, type ReviewAnswer, type ReviewSession} from "./review-session.ts";
import {reviewSpeech} from "./review-speech.ts";
import { validateEncounter, videoId, translationLabel } from "../../src/learning/encounter.js";
import { identity } from "../../src/learning/store.js";
import { expressionSearch } from "../../src/learning/expression.js";
import { expressionComparison, expressionGoal, expressionLegacySelection, expressionReport, openExpressionGoal, openExpressionLesson, pendingExpressionEntries, pendingExpressions, resumeExpressionId } from "./expression.ts";
const byId = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const view = byId("view"),
  modal = byId<HTMLDialogElement>("dialog"),
  body = byId("dialog-body");
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  content = "",
) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.textContent = content;
  return node;
}
function notice(message = "") {
  const n = byId("notice");
  n.textContent = message;
  n.hidden = !message;
  const error = byId("mini-error");
  error.textContent = message;
  error.hidden = !message;
}
function displayError(error: unknown) {
  const msg = ipcErrorMessage(error);
  if (modal.open) {
    let n = body.querySelector(".message");
    if (!n) {
      n = el("p", "message");
      body.append(n);
    }
    n.textContent = msg;
  } else notice(msg);
}
function action(text: string, fn: () => unknown, cls = "outline") {
  const b = el("button", cls, text);
  b.type = "button";
  b.onclick = async () => {
    if (b.disabled) return;
    b.disabled = true;
    try {
      await fn();
    } catch (e) {
      displayError(e);
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
function inputLabel(label: string, control: HTMLElement) {
  const l = el("label", "field", label);
  l.append(control);
  return l;
}
function actions(...nodes: HTMLElement[]) {
  const a = el("div", "actions");
  a.append(...nodes);
  return a;
}
function modalStart(title: string, language?: "en") {
  stopReviewControls?.();
  stopReviewControls = undefined;
  body.classList.remove("review-sheet","review-complete");
  delete body.dataset.study;
  const heading = el("h2", "", title);
  if (language) heading.lang = language;
  body.replaceChildren(heading);
  if (!modal.open) modal.showModal();
}
function fileInput(accept: string, chosen: (file: File) => Promise<void>) {
  const f = el("input");
  f.type = "file";
  f.accept = accept;
  f.onchange = async () => {
    if (f.files?.[0])
      try {
        await chosen(f.files[0]);
      } catch (e) {
        displayError(e);
      }
  };
  f.click();
}
async function readFile(file: File) {
  if (file.size > 12_000_000) throw Error("文件超过 12 MB，请分开导入。");
  return file.text();
}
async function settings(afterConnect?:()=>Promise<void>) {
  modalStart("AI 连接");
  const current = await window.folio.status(),
    provider = el("select"),
    model = el("input"),
    key = el("input");
  for (const [v, label] of [
    ["deepseek", "DeepSeek"],
    ["openai", "OpenAI"],
  ]) {
    const o = el("option", "", label);
    o.value = v;
    provider.append(o);
  }
  provider.value = current?.provider || "deepseek";
  model.value = current?.model || "";
  model.placeholder = "填写账户可用的模型 ID";
  key.type = "password";
  key.autocomplete = "off";
  key.placeholder = "仅本次运行使用";
  body.append(
    el(
      "p",
      "small",
      current
        ? "当前已配置 " + current.provider + " · " + current.model
        : "词典和本地练习可以离线使用。生成 AI 日课时使用这里的连接。",
    ),
    inputLabel("翻译服务", provider),
    inputLabel("模型", model),
    inputLabel("API Key", key),
    el(
      "p",
      "small",
      "按所选服务计费。生成日课会发送所选表达、原句、词义和学习偏好。自动判分会发送本题的作答和原句。关闭软件后清除密钥。",
    ),
  );
  body.append(
    actions(
      action(
        "使用此连接",
        async () => {
          await window.folio.connect({
            provider: provider.value as Provider,
            model: model.value,
            secret: key.value,
          });
          key.value = "";
          connectionLabel =
            provider.selectedOptions[0].text + " · " + model.value.trim();

          modal.close();
          render();
          notice("已配置。第一次查询会验证服务与密钥。");
          if (afterConnect) await afterConnect();
        },
        "solid",
      ),
      action("断开", async () => {
        await window.folio.disconnect();
        key.value = "";
        connectionLabel = "本地学习";

        modal.close();
        render();
      }),
    ),
  );
}

async function translationSettings() {
  modalStart("翻译 API");
  const key = el("input"), status = el("p","small");
  key.type = "password";
  key.autocomplete = "off";
  status.setAttribute("role","status");
  body.append(el("p","small","Google Cloud 翻译只接收你主动选择翻译的英文表达。API Key 仅在本次运行使用。"),
    inputLabel("Google Cloud 翻译 API Key",key),status,actions(
      action("保存连接",async () => {
        await service("translationConnection",key.value);
        key.value = "";
        status.textContent = "已保存。可在表达库用翻译 API 补释义。";
      },"solid"),
      action("断开翻译 API",async () => {
        await service("translationConnection",null);
        key.value = "";
        status.textContent = "已断开。";
      })));
  const available = await service("translationConnection");
  if (status.isConnected && modal.open) status.textContent = available ? "已配置 Google Cloud 翻译。" : "尚未配置。";
}
type Page = "read" | "library" | "words" | "patterns" | "growth" | "daily";
let level = "", dailyLoad = 5, focusGoal: "mixed" | "reading" | "listening" = "mixed";
let weeklyTarget = 3;
let dayPreferences: {reviewOnlyDate?:string; groupDate?:string; extraGroups?:number} = {};
let meaningMode: MeaningMode = "fill", meaningAI = false;
const reviewCards = window.folio.reviewCards === true;
let autoSpeak = true, autoAdvance = false;
let reviewSession: ReviewSession | undefined, reviewDate = "";
let reviewUndo: {id:string; token:string; text:string; entry?:ReviewSession["queue"][number]} | undefined;
let stopReviewControls: (()=>void) | undefined;
let reminderPrefs: {reminderTime?:string; snoozeUntil?:number; mutedDate?:string; announcedDate?:string} = {};
const goals = {mixed:"日常读听", reading:"独立阅读网页", listening:"听懂视频原声"};
const today = (now = Date.now(), pinId?: string) => planFolioDay(cards, dailyLoad, now, focusGoal, pinId,dayPreferences);
const lessonPreferences = () => ({level, goal: focusGoal});
const draftsKey = "folio.lessonDrafts.v1";
const reviewSessionKey = "folio.reviewSession.v1";
let drafts: LessonDrafts = {drafts: {}};
let legacyExposure: {date: string; keys: string[]} | undefined;
function dailyResume(plan = today(), now = Date.now()) {
  if (!plan.queue.length) return;
  const expression = resumeExpressionId(plan.queue as Card[]);
  if (expression) return {card:plan.queue.find((card:Card) => card.id === expression) as Card,task:undefined};
  const eligible = today(now,drafts.active?.cardId).queue as Card[];
  return resumeLesson(drafts, eligible, localDate(now), lessonPreferences(),reviewCards);
}
type LinkStatus = {
  desktopVersion: string;
  assistantVersion: string | null;
  protocol: number;
  assistantProtocol: number | null;
  assistantVerifiedAt?: number;
  connected: boolean;
  fluentReadEnabled: boolean | null;
  compatible: boolean;
  firstCapture?: {context: string; text: string; pending: boolean};
  migration?: {backupPath: string; kept: number; needsReview: number};
  issues?: string;
};
let page: Page = "read",
  cards: Card[] = [],
  connectionLabel = "本地学习";
let legacyRecords: Card[] = [];
let expressionComparisons: ExpressionComparison[] = [];
let linkStatus: LinkStatus | undefined;
let pairPanel: HTMLElement | undefined;
let pendingOnly = false, libraryTerm = "", libraryDate = "";
let captureNotes: Record<string,{before:string;after:string}> = {};
const service = (command: string, data?: unknown) =>
  window.folio.study(command, data);
let nextDue: ReturnType<typeof setTimeout>;
let refreshNumber = 0, linkRequest = 0;
async function refreshLink() {
  const id = ++linkRequest, updated: LinkStatus = await service("linkStatus");
  if (id !== linkRequest) return;
  const changed = JSON.stringify([updated.firstCapture, updated.migration]) !==
    JSON.stringify([linkStatus?.firstCapture, linkStatus?.migration]);
  linkStatus = updated;
  if (pairPanel?.isConnected) showPairStatus(pairPanel);
  if (changed && page === "read") render();
}
async function refresh() {
  const request = ++refreshNumber;
  const state = await service("read");
  if (request !== refreshNumber) return;
  cards = state.records;
  if (page === "library") {
    const notes = await service("captureNotes").catch(() => null);
    if (request !== refreshNumber) return;
    captureNotes = notes ?? {};
  }
  legacyRecords = state.legacyRecords ?? [];
  expressionComparisons = state.expressionComparisons ?? [];
  level = state.preferences.chosenLevel ? state.preferences.level : "";
  clearTimeout(nextDue);
  const now = Date.now();
  dailyLoad = state.preferences.dailyLoad || 5;
  focusGoal = state.preferences.focusGoal || "mixed";
  weeklyTarget = state.preferences.weeklyTarget || 3;
  dayPreferences = state.preferences;
  meaningMode = state.preferences.meaningMode || (reviewCards ? "choice" : "fill");
  autoSpeak = state.preferences.autoSpeak !== false;
  autoAdvance = state.preferences.autoAdvance === true;
  meaningAI = state.preferences.meaningAI !== false;
  reminderPrefs = state.preferences;
  const plan = today();
  const reminder = reminderStatus(reminderPrefs, !!plan.queue.length, now);
  const next = Math.min(plan.midnight,reminder.next,...cards.filter(c => c.learning && c.due > now).map(c => c.due));
  if (Number.isFinite(next)) nextDue = setTimeout(() => refresh().catch(displayError), Math.min(next - now + 50, 2147483647));
  render();
  if (reminder.ring) await service("reminder","announce");
}
function go(p: Page) {
  page = p;
  notice();
  render();
  if (p === "library") void service("captureNotes").then(notes => {
    if (notes && page === "library" && JSON.stringify(notes) !== JSON.stringify(captureNotes)) {
      captureNotes = notes;
      render();
    }
  }).catch(() => {});
  document.querySelector("main")!.scrollTop = 0;
}
function sourceName(url: string) {
  return videoId(url)
    ? "YouTube"
    : new URL(url).hash.startsWith("#t=")
      ? "视频"
      : "网页";
}
function sourceButton(url: string, afterOpen?: () => void, range?:{start:number;end:number}) {
  const u = new URL(url),
    time = parseInt(u.searchParams.get("t") || u.hash.slice(3) || "0");
  if (range && (videoId(url) || /\.(mp4|webm|ogg|mp3|m4a)$/i.test(u.pathname))) {
    return action("回听整句",async () => {await service("openRange",{url,...range}); afterOpen?.();},"minor");
  }
  const text =
    videoId(url) || u.hash.startsWith("#t=")
      ? "打开到这一处 · " +
        Math.floor(time / 60) +
        ":" +
        String(time % 60).padStart(2, "0")
      : "回到原网页";
  return action(text, async () => {await service("open",url); afterOpen?.();}, "minor");
}

function expressionHooks() {
  return {el,action,actions,label:inputLabel,start:modalStart,body,request:service,refresh,
    source:sourceButton,cards:()=>cards};
}
function render() {
  const names = { read: "今日学习", library: "表达库", words: "词汇记忆", patterns: "句式与表达", growth: "成长路线", daily: "生活小练" };
  byId("section-title").textContent = names[page];
  byId("connection-label").textContent = connectionLabel;
  byId("total").textContent = String(cards.length);
  const plan = today(), count = plan.queue.length;
  const reminder = reminderStatus(reminderPrefs, !!count);
  byId("mini").classList.toggle("reminding",reminder.active);
  byId("mini-reminder").hidden = !reminder.active;
  byId("mini-count").textContent = reminder.active ? "复习时间到了 · 待学 " + count + " 条" : "今日完成 " + plan.finished.length + " · 待学 " + count;
  const snoozed = !!reminderPrefs.snoozeUntil && reminderPrefs.snoozeUntil > Date.now();
  byId("mini-task").textContent = !count ? (plan.finished.length ? "今天这组学完了，继续去看喜欢的内容吧。" :
    cards.length ? "目前没有到期任务。" : `遇到想学的英语，选中后按 ${window.folio.mac ? "⌥⇧J" : "Alt+Shift+J"}。`) :
    reminder.muted ? "今天已静音。想练时仍可随时开始。" : snoozed ? "稍后提醒 · " + new Date(reminderPrefs.snoozeUntil!).toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"}) : queueReason(plan.queue);
  const retries = !count && pendingFolioChecks(cards).length;
  if (retries) byId("mini-task").textContent = "今天有 " + retries + " 项可以按原题型回练。";
  byId("mini-review").textContent = retries ? "回练薄弱词" : dailyResume(plan) ? "继续今日学习" : "开始今日学习";
  byId<HTMLButtonElement>("mini-review").disabled = !count && !retries;
  const warmCount = reviewCards ? todayWarmup(cards).length : 0, warm = byId("mini-warmup");
  if (warm) {
    warm.hidden = !warmCount;
    warm.textContent = warmCount ? warmupText(warmCount) : "";
  }
  document
    .querySelectorAll<HTMLButtonElement>("[data-page]")
    .forEach((b) => b.classList.toggle("active", b.dataset.page === page));
  view.replaceChildren();
  if (page === "library") libraryView();

  else if (page === "daily") dailyView();
  else if (page === "growth") growth();
  else if (page === "patterns" || page === "words") deckView(page);
  else home();
}
function home() {
  const now = Date.now(), plan = today(now);
  const resumed = dailyResume(plan, now);
  const queueCards: Card[] = resumed ? today(now, resumed.card.id).queue : plan.queue;
  const pending = cards.filter(c => c.pendingMeaning).length;
  const head = el("div", "heading");
  head.append(el("h1", "", "今日学习"), el("span", "meta", new Date().toLocaleDateString("zh-CN", {month:"long",day:"numeric"})));
  view.append(head);
  const paper = el("section", "lesson-panel");
  if (!cards.some(c => c.learning && !c.pendingMeaning) && !plan.finished.length) {
    paper.append(el("h2", "", "从今天卡住的那句英语开始"),
      el("p", "", "照常去读新闻、逛论坛或看视频。遇到想学的英语，把表达和原句一起收录，拾页会为它安排接下来的学习。"),
      actions(action("连接浏览器", pairDialog, "solid"), action("手动收录一句", manual)));
  } else {
    const card = queueCards[0];
    const target = plan.finished.length + plan.queue.length;
    paper.append(el("p", "label", goals[focusGoal] + "　·　今日进度　" + plan.finished.length + " / " + target + " 条"));
    const meter = el("progress"); meter.max = Math.max(1,target); meter.value = plan.finished.length;
    meter.setAttribute("aria-label", "今日学习进度"); paper.append(meter);
    if (card) {
      const stage = stageOf(card) as Stage;
      paper.append(el("h2", "", card.expressionTask ? "我想会用" : stageNames[stage]), el("p", "small", lessonReason(card)),
        el("p", "", queueReason(queueCards)), actions(
          action(resumed ? "继续今日学习" : "开始今日学习", () => startDaily(), "solid"),
          action("AI 日课", () => startAIDaily())));
    } else {
      paper.append(el("h2", "", plan.finished.length ? "今天这组学完了" : "今天还没有到期的表达"),
        el("p", "", "继续浏览自己想看的内容。再遇到学过的表达时，试着先读原文，卡住再打开释义。"));
      const upcoming = cards.filter(c => c.learning && !c.pendingMeaning).flatMap(c => [c.due,...(c.sourceReviews ?? []).map(s => s.due)]);
      const future = Math.min(...upcoming.filter(date => date > now));
      if (Number.isFinite(future)) paper.append(el("p", "small", "最近一次到期：" + new Date(future).toLocaleString("zh-CN",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})));
    }
  }
  const onlyReview = dayPreferences.reviewOnlyDate === localDate(now);
  if (plan.queue.length || onlyReview) paper.append(action(onlyReview ? "恢复新义项" : "今天只复习", async () => {
    await service("dayOption", onlyReview ? "mixed" : "review");
    await refresh();
  },"minor"));
  const warm = reviewCards ? todayWarmup(cards,now).length : 0;
  if (warm) paper.append(action(warmupText(warm),launchWarmup,"warmup-tag"));
  if (canReviewMore(now)) paper.append(action("再来一组", reviewMore, "solid"));
  view.append(paper);
  if (pending) paper.append(actions(el("span", "small", "待补释义 · " + pending + " 条"), action("去补释义", () => {
    pendingOnly = true;
    libraryTerm = "";
    libraryDate = "";
    go("library");
  })));
  const pendingSentences = cards.flatMap(card => {
    const entries = pendingExpressionEntries(card);
    return entries.length ? [{card,entries}] : [];
  });
  if (pendingSentences.length) {
    const count = pendingSentences.reduce((total, item) => total + item.entries.length,0);
    paper.append(action("待判或待补答的造句 · " + count, () => {
      const open = ({card,entries}:typeof pendingSentences[number]) => pendingExpressions(card,entries,expressionHooks());
      if (pendingSentences.length === 1) return open(pendingSentences[0]);
      modalStart("待判或待补答的造句");
      for (const item of pendingSentences) body.append(action(item.entries[0].answer,() => open(item)));
    }));
  }
  if (linkStatus?.firstCapture) {
    const receipt = el("details", "lesson-queue");
    receipt.open = true;
    receipt.append(el("summary", "", "浏览器试收 · 已收到首条原句"));
    appendFirstCapture(receipt, linkStatus.firstCapture);
    view.append(receipt);
  }
  if (linkStatus?.migration) {
    const migration = linkStatus.migration;
    const result = el("details", "lesson-queue");
    result.open = true;
    result.append(el("summary", "", "学习库已升级"),
      el("p", "", "已迁移 " + migration.kept + " 条，保留 " + migration.needsReview + " 条供回查。"),
      el("p", "small quote", "原库备份　" + migration.backupPath));
    if (migration.needsReview) result.append(action("在表达库查看旧记录", () => go("library")));
    view.append(result);
  }
  if (cards.some(c=>!c.pendingMeaning && (c.url || c.encounters?.some(e=>e.url)))) paper.append(action("用读过或看过的内容自检",chooseSource));
  const retries = pendingFolioChecks(cards);
  if (!plan.queue.length && retries.length) paper.append(action("当天回练 · " + retries.length, correctionRound));
  if (cards.length) view.append(weeklyPanel());
  if (queueCards.length) {
    const queue = el("section", "lesson-queue");
    queue.append(el("h2", "section-heading", "今天会练这些"));
    for (const c of queueCards) {
      const row = el("div", "lesson-line");
      const label = c.expressionTask || stageOf(c) === "rebuild" ? (focusOf(c).title || "从收录的原句还原") : c.text;
      row.append(el("strong","",label),el("span","small",c.expressionTask ? "我想会用" : c.sourceSupplement ? "来源补练 · " + modeNames[c.sourceSupplement.mode] : stageNames[stageOf(c) as Stage]));
      queue.append(row);
    }
    view.append(queue);
  }
  if (plan.finished.length) {
    const recap = el("details", "lesson-queue"); recap.append(el("summary","","今天已练 · " + plan.finished.length));
    for (const c of plan.finished as Card[]) {
      const entry = studyEntryForDate(c,localDate(now));
      if (!entry) continue;
      const main = c.course?.history.find(item => item.at === entry.at);
      const checked = main?.correction?.result === "corrected" || main?.wordCheck === "spelled" ? " · 已订正" : "";
      recap.append(el("p","small",c.text + " · " + outcomeNames[entry.outcome as Outcome] + checked + " · 下次" + stageNames[stageOf(c) as Stage]));
    }
    recap.append(action("查看今日结果",dailySummary));
    view.append(recap);
  }
}
function warmupText(count: number) {
  return `今天新收了 ${count} 个词 · 趁热过一遍`;
}
function canReviewMore(now = Date.now()) {
  const date = localDate(now), groups = dayPreferences.groupDate === date ? dayPreferences.extraGroups || 0 : 0;
  return today(now).finished.length >= dailyLoad * (groups + 1) &&
    !!planFolioDay(cards,dailyLoad,now,focusGoal,undefined,{...dayPreferences,groupDate:date,extraGroups:groups+1}).queue.length;
}
async function reviewMore() {
  await service("dayOption","more");
  await refresh();
  reviewSession = undefined;
  localStorage.removeItem(reviewSessionKey);
  startDaily();
}
const outcomeNames = {independent:"独立完成", hint:"借助提示", forgot:"需要再学"};
let displayedStudyDays: ReadonlySet<string> | undefined;
function weeklyPanel() {
  const evidence = learningWeek(cards);
  const panel = el("section","week-panel");
  panel.append(el("h2","","本周练习 · " + evidence.count + " 次"),
    el("p","","任选 " + weeklyTarget + " 天完成至少一条日课。已练 " + evidence.days.size + " 天。"),weeklyStampStrip(evidence));
  for (const [label,entries] of [["至少一天后想起 · 本周首次",evidence.first],["本周仍记得",evidence.retained],
      ["在另一篇真实原文里读懂",evidence.transfers]] as const) {
    const detail = el("details");
    const count = new Set(entries.map(e => e.id)).size;
    detail.append(el("summary","",label + " · " + count + " 个义项"));
    for (const e of entries) {
      detail.append(el("p","",e.text + " · " + localDate(e.at)),el("p","quote",e.context));
      if ("answer" in e) detail.append(el("p","small","作答　" + e.answer));
      if ("credited" in e && e.credited) detail.append(el("p","small","已抵当组认义"));
      if (e.url) detail.append(sourceButton(e.url));
    }
    panel.append(detail);
  }
  const [monday] = weekProgress(cards,weeklyTarget).days;
  if (monday) panel.append(expressionReport(cards,expressionComparisons,+new Date(monday.date + "T00:00:00"),Date.now(),expressionHooks()));
  return panel;
}
function weeklyStampStrip(evidence = learningWeek(cards)) {
  const todayDate = localDate(), strip = el("div","week-days");
  weekProgress([],weeklyTarget).days.forEach(({date},i) => {
    const studied = evidence.days.has(date);
    const tile = el("span",studied ? "done" : "","一二三四五六日"[i]);
    tile.setAttribute("aria-label",date + (studied ? " 已练" : " 尚无练习记录"));
    if (date === todayDate) {
      tile.setAttribute("aria-current","date");
      if (studied && displayedStudyDays && !displayedStudyDays.has(date)) tile.classList.add("new-stamp");
    }
    if (studied) {
      const stamp = el("span", "day-stamp", "❀");
      stamp.setAttribute("aria-hidden", "true");
      tile.append(stamp);
    }
    strip.append(tile);
  });
  displayedStudyDays = evidence.days;
  return strip;
}

function startDaily(preferWords = false) {
  const now = Date.now(), plan = today(now);
  const resumed = dailyResume(plan, now);
  const first:Card | undefined = resumed?.card ?? (preferWords ? plan.queue.find((c: Card) => deck(c) === "words") : undefined) ?? plan.queue[0];
  if (reviewCards) {
    reviewDate = localDate(now);
    reviewSession = restoreDailyReview(reviewDate) ??
      (first ? startReviewSession([first.id,...plan.queue.map((row:Card) => row.id)]) : undefined);
    if (reviewSession?.queue.length) return presentReview();
  }
  if (!first && pendingFolioChecks(cards).length) { correctionRound(); return; }
  if (!first) { if (modal.open) modal.close(); go("read"); return; }
  guidedLesson(first, {task: resumed?.task, date: localDate(now)});
}

function keepDailyReview() {
  if (!reviewSession || reviewSession.warmup) return;
  try {
    localStorage.setItem(reviewSessionKey,JSON.stringify({date:reviewDate,queue:reviewSession.queue,results:[...reviewSession.results]}));
  } catch { /* A full local draft cache leaves this session in memory. */ }
}

function restoreDailyReview(date: string): ReviewSession | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem(reviewSessionKey) || "null");
    if (!raw || raw.date !== date || !Array.isArray(raw.queue) || !raw.queue.length || !Array.isArray(raw.results)) return;
    return {queue:raw.queue,results:new Map(raw.results),warmup:false};
  } catch { return; }
}

function presentReview(task?: CoachTask) {
  keepDailyReview();
  while (reviewSession?.queue.length) {
    const item = reviewSession.queue[0];
    const progress = reviewSession.results.get(item.id);
    const retry = item.repeats > 0 && progress?.latest === "miss";
    const scope = reviewSession.warmup || retry ? cards : today().queue as Card[];
    const card = scope.find(row => row.id === item.id && row.learning && !row.pendingMeaning && !needsMeaningCheck(row));
    if (card) {
      const last = card.course?.history.at(-1);
      const retryAt = retry && !reviewSession.warmup && last && localDate(last.at) === localDate() ? last.at : undefined;
      if (!retry || retryAt !== undefined || reviewSession.warmup)
        return guidedLesson(card,{task:task ?? (!reviewSession.warmup && drafts.active?.cardId === card.id ? drafts.active.task : undefined),
          date:reviewDate,retryAt,inReview:true,warmup:reviewSession.warmup});
    } else if (!reviewSession.warmup) {
      const original = cards.find(row => row.id === item.id && row.learning && !needsMeaningCheck(row));
      const entry = original?.course?.history.at(-1);
      if (entry?.meaning && localDate(entry.at) === reviewDate && !progress) {
        const answer = entry.outcome === "forgot" ? "miss" : entry.outcome === "hint" ? "fuzzy" : "correct";
        reviewSession = advanceReview(reviewSession,answer);
        task = undefined;
        continue;
      }
    }
    reviewSession = advanceReview(reviewSession,"mastered");
    task = undefined;
  }
  keepDailyReview();
  dailySummary();
}

function nextReview(answer: ReviewAnswer | "skip" | "mastered" | "completed") {
  if (!reviewSession) return;
  reviewSession = advanceReview(reviewSession,answer);
  presentReview();
}

async function launchWarmup() {
  if (byId<HTMLDialogElement>("quick-capture")?.open || (modal.open && body.dataset.study)) return;
  await refresh();
  const eligible: Card[] = todayWarmup(cards);
  if (!eligible.length) return;
  if (document.body.classList.contains("compact")) {
    await service("windowMode","lesson");
    document.body.classList.add("corner-lesson");
  }
  reviewDate = localDate();
  reviewSession = startReviewSession(eligible.map(card => card.id),true);
  presentReview();
}

function masteryToast() {
  const undo = reviewUndo;
  if (!undo) return;
  const toast = el("div","review-toast");
  const receipt = el("span","",`已掌握 ${undo.text}`);
  receipt.setAttribute("role","status");
  const revert = action("撤销",async () => {
    await service("reviewMastery",{id:undo.id,token:undo.token});
    reviewUndo = undefined;
    await refresh();
    if (reviewSession && undo.entry && !reviewSession.queue.some(item => item.id === undo.id)) {
      const wasEmpty = !reviewSession.queue.length;
      reviewSession.queue.splice(1,0,undo.entry);
      keepDailyReview();
      if (wasEmpty && modal.open) presentReview();
    }
    toast.remove();
  },"minor");
  toast.append(receipt,revert);
  if (body.classList.contains("review-complete")) body.append(toast);
  else body.prepend(toast);
}

async function startAIDaily(continueImmediately = false) {
  reviewSession = undefined;
  const resumed = dailyResume();
  const filter = {excludeId:resumed?.card.id,lightweight:reviewCards};
  modalStart("AI 日课");
  const anchor = el("div", "lesson-body", "正在读取剩余题目…");
  const local = action(resumed ? "继续当前题" : "做本地练习", startDaily);
  body.append(anchor, local);
  type Session = {first?: Card; task?: CoachTask; missing: number; remaining: number; date: string};
  const alive = () => anchor.isConnected && modal.open;
  const begin = (session: Session) => {
    if (!alive()) return;
    if (session.date !== localDate()) throw Error("日期已变化，请重新打开 AI 日课。");
    if (reviewCards && (resumed || session.first)) {
      const first = (resumed?.card ?? session.first)!;
      reviewDate = session.date;
      reviewSession = startReviewSession([first.id,...today().queue.map((row:Card) => row.id)]);
      presentReview(resumed?.task ?? session.task);
      return;
    }
    if (resumed) {
      const active = dailyResume();
      if (active?.card.id !== resumed.card.id)
        throw Error("当前题已更新，请重新打开 AI 日课。");
      guidedLesson(active.card, {task: active.task, date: session.date, continueWithAI: true});
    }
    else if (session.first)
      guidedLesson(session.first, {task: session.task, date: session.date, continueWithAI: true});
    else startDaily();
  };
  function show(session: Session) {
    if (!alive()) return;
    if (continueImmediately && (resumed || session.first) && !session.missing) { begin(session); return; }
    const status = el("p", "small");
    status.setAttribute("role", "status");
    const ready = connectionLabel !== "本地学习";
    const submit = session.missing ? action(ready ? "生成并继续" : "配置 AI 连接", async () => {
      if (!ready) { await settings(() => startAIDaily()); return; }
      status.textContent = "正在按你的原句出题…";
      try {
        begin(await service("coachPrepare", filter));
      } catch (error) {
        if (alive()) {
          status.textContent = "出题未完成，可重试或继续本地练习。";
          displayError(error);
        }
      }
    }, "solid") : action(resumed ? "续做后接上 AI 日课" : "开始剩余练习", () => begin(session), "solid");
    const remaining = session.remaining + Number(!!resumed);
    anchor.replaceChildren(el("p", "", "今天还剩 " + remaining + " 条 · 需生成 " + session.missing + " 条"));
    if (resumed && session.remaining) anchor.append(el("p", "small", "先续做当前题，后面的题使用 AI 日课。"));
    if (session.missing) anchor.append(el("p", "small", "生成时会将入选表达、原句、释义、学习方向、水平和上次结果发给所选服务，按该服务计费。"));
    if (session.remaining) anchor.append(submit, status);
    else if (!remaining) local.replaceWith(action("返回今日学习", () => { modal.close(); go("read"); }));
  }
  try { show(await service("coachPreview", filter)); }
  catch (error) {
    if (alive()) {
      anchor.textContent = "未能读取 AI 日课。";
      displayError(error);
    }
  }
}
function markedSentence(sentence:string, word:string) {
  const line = el("p","quote");
  let offset = 0;
  for (const hit of ranges(sentence,termPattern([word]))) {
    line.append(document.createTextNode(sentence.slice(offset,hit.start)),el("mark","",hit.term));
    offset = hit.end;
  }
  line.append(document.createTextNode(sentence.slice(offset)));
  return line;
}

function speakerIcon(variant: "sound" | "muted" | "play") {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns,"svg"), path = document.createElementNS(ns,"path");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("aria-hidden","true");
  path.setAttribute("d", variant === "play" ? "M9 5.5v13l10-6.5z" : variant === "muted" ?
    "M3 10h4l5-4v12l-5-4H3z M16 10l5 5m0-5l-5 5" :
    "M3 10h4l5-4v12l-5-4H3z M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12");
  svg.append(path);
  return svg;
}

function memoryStrength(interval = 0) {
  const stages = [0,3,7,14,30];
  const strength = el("div","memory-strength");
  strength.setAttribute("role","img");
  strength.setAttribute("aria-label",interval ? `记忆强度 ${interval} 天` : "记忆强度 新词");
  const petals = el("span","memory-petals");
  petals.setAttribute("aria-hidden","true");
  for (const level of stages) petals.append(el("i",level <= interval ? "inked" : ""));
  strength.append(petals,el("span","",interval ? `${interval}天` : "新词"));
  return strength;
}

function pronunciation(container:HTMLElement, word:string) {
  const synth = window.speechSynthesis;
  const voice = synth?.getVoices().find(v => v.localService && /^en(?:-|$)/i.test(v.lang));
  if (!voice) return;
  container.append(action("听单词发音",() => {
    synth.cancel();
    const line = new SpeechSynthesisUtterance(word);
    line.voice = voice; line.lang = voice.lang;
    line.onerror = e => {
      if (container.isConnected && modal.open && !["canceled","interrupted"].includes(e.error))
        displayError(Error("本机英语语音播放失败。"));
    };
    synth.speak(line);
  },"minor"));
}

function wordNotes(c:Card) {
  const focus = focusOf(c), box = el("section","word-notes");
  box.append(el("h3","english-heading",c.text),el("p","trans",focus.translation),markedSentence(focus.context,c.text));
  pronunciation(box,c.text);
  if (focus.url) box.append(sourceButton(focus.url));
  const parts = c.memo?.parts || wordParts(c.text);
  if (parts) box.append(el("p","small",parts));
  if (c.memo?.scene) box.append(el("p","","我的联想　" + c.memo.scene));
  if (c.memo?.sketch) {
    const {canvas} = sketchPad(c.memo.sketch);
    canvas.inert = true; box.append(canvas);
  }
  if (c.memo?.sentence) box.append(el("p","quote",c.memo.sentence));
  return box;
}

function correctionRound() {
  const [card] = pendingFolioChecks(cards) as Card[];
  if (!card) { dailySummary(); return; }
  guidedLesson(card, {retryAt:card.course!.history.at(-1)!.at});
}

function correctionSummary(corrected: boolean) {
  modalStart(corrected ? "已订正" : "已记录回练");
  body.append(el("p", "small", "下次按原计划复习。"));
  if (pendingFolioChecks(cards).length) body.append(action("回练下一题", correctionRound, "solid"));
  body.append(action("查看今日结果", dailySummary));
}

function dailySummary() {
  if (reviewCards) return reviewCompletion();
  modalStart("今日学习结果");
  const now = Date.now(), {finished} = today(now) as {finished:Card[]};
  const results = finished.map(card => ({card,entry:studyEntryForDate(card,localDate(now))}));
  const independent = results.filter(({entry}) => entry?.outcome === "independent" && !("webCredit" in entry));
  body.append(el("p","",finished.length + " 个义项完成 · 独立完成 " + independent.length + " 个"));
  for (const {card} of independent) {
    const due = card.expression?.enabled ? Math.min(card.due,card.expression.due) : card.due;
    const row = el("div","lesson-line");
    row.append(el("p","",card.text + " · 下次练习 " + localDate(due)));
    if (!card.expression?.enabled) row.append(action("我想会用",()=>openExpressionGoal(card,expressionHooks()),"minor"));
    body.append(row);
  }
  const buttons = actions();
  const weak = pendingFolioChecks(cards).length;
  if (weak) buttons.append(action("再练刚才卡住的 " + weak + " 个义项", correctionRound));
  buttons.append(action("返回今日学习", () => {modal.close(); go("read");}));
  body.append(buttons);
}

function reviewCompletion() {
  const session = reviewSession, warmup = session?.warmup;
  modalStart(warmup ? "今天的新词热身完成" : "今日学习完成");
  body.classList.add("review-complete");
  const finished = today().finished as Card[];
  const results = session?.results ?? new Map(finished.map(card => {
    const entry = studyEntryForDate(card,localDate());
    const first = entry?.outcome === "independent" ? "correct" : entry?.outcome === "hint" ? "fuzzy" : "miss";
    return [card.id,{first,latest:first}] as const;
  }));
  const first = [...results.values()].filter(result => result.first === "correct").length;
  const correct = [...results.values()].filter(result => result.latest === "correct").length;
  const stamp = el("div","review-stamp","❀");
  stamp.setAttribute("aria-hidden","true");
  body.append(stamp,el("p","review-score",`${first} / ${results.size} 首次认出`),
    el("p","small",results.size ? `本组最终正确率 ${Math.round(correct / results.size * 100)}%` : "本组没有作答记录"));
  if (warmup) body.append(el("p","small","热身已记录，正式复习按原计划进行。"));
  body.append(weeklyStampStrip());
  const eligible = cards.filter(card => results.has(card.id) && card.learning && !card.expression?.enabled);
  if (eligible.length) {
    const chips = el("div","review-optins");
    for (const card of eligible) chips.append(action(card.text + " · 我想会用",async () => {
      await service("expression",{operation:"goal",cardId:card.id,enabled:true,scene:card.expression?.scene ?? ""});
      await refresh();
      if (chips.isConnected && modal.open) reviewCompletion();
    },"paper-tag"));
    body.append(chips);
  }
  const controls = actions();
  if (canReviewMore()) controls.append(action("再来一组",reviewMore,"solid"));
  else if (today().queue.length) controls.append(action("继续今日学习",() => {reviewSession = undefined; startDaily();},"solid"));
  const weak = pendingFolioChecks(cards).length;
  if (!warmup && weak) controls.append(action("回练薄弱词",() => {reviewSession = undefined; correctionRound();},"minor"));
  controls.append(action("收回便签",async () => {modal.close(); await switchWindow(true);},controls.children.length ? "outline" : "solid"));
  body.append(controls);
  masteryToast();
}

function lessonReason(c: Card) {
  if (c.expressionTask) return c.expression?.phase === "scene" ? "用这个搭配为自己的场景写句话。" : "从收录原句中想起目标英文。";
  if (c.sourceSupplement) return "用上次复盘卡住的原句，再练一次" + modeNames[c.sourceSupplement.mode] + "。";
  if (c.course?.history.at(-1)?.outcome === "forgot") return "上次没有想起，今天先回到原句。";
  return {
    recall:"用自己的话回想这句的意思，再对照当时的释义。",
    rebuild:"上次已经读懂了，今天试着从语境还原英文。",
    apply:"你已经回想过英文，今天把这个表达用在自己的经历里。",
    maintain:independentElsewhere(c) ? "你在新语境中自评读懂过这个表达，今天做一次延迟回忆。" :
      "你已经练过实际运用。今天再回想一次，也留意它下次在真实内容里出现。"
  }[stageOf(c) as Stage];
}
type LessonOptions = {task?: CoachTask; date?: string; continueWithAI?: boolean; retryAt?: number; inReview?:boolean; warmup?:boolean};

async function verifyWrittenMeaning(card: Card, source: MeaningSource, answer: string,
    question: {sourceMode:ReplayMode} | {due:number; stage:Stage; retryAt?:number; lightweight?:boolean}): Promise<WrittenMeaningFeedback> {
  const latest = cards.find(row => row.id === card.id) ?? card;
  if (matchesMeaning(latest,source.translation,answer)) return {verdict:"correct",method:"local"};
  if (!meaningAI) return {verdict:"unsure",reason:"本地未匹配，AI 判释义已关闭。可在学习设置中开启后重试。"};
  const {context,url,translation} = source;
  const result: MeaningFeedback = await service("judgeMeaning",{id:card.id,context,url,translation,...question,answer});
  return {verdict:result.verdict,reason:result.reason,reusable:result.reusable,method:"ai"};
}

function answerVerifier(input: HTMLInputElement | HTMLTextAreaElement, status: HTMLElement, alive: () => boolean) {
  let attempt = 0;
  return {
    cancel() { attempt++; input.readOnly = false; },
    async check(judge: (answer: string) => Promise<PracticeFeedback>, apply: (feedback: PracticeFeedback) => void,
        valid: (answer: string) => boolean = value => !!meaningKey(value), invalid = "先写下你想到的释义。") {
      const answer = input.value.trim();
      if (!valid(answer)) { status.textContent = invalid; input.focus(); return; }
      const current = ++attempt;
      input.readOnly = true;
      status.textContent = "正在核对…";
      let result: PracticeFeedback;
      try { result = await judge(answer); }
      catch (error) {
        result = {verdict:"unsure",reason:ipcErrorMessage(error)};
      }
      if (current !== attempt || !alive()) return;
      input.readOnly = false;
      if (answer === input.value.trim()) apply(result);
    },
  };
}

function showPracticeResult(result: PracticeFeedback | undefined, status: HTMLElement, controls: HTMLElement,
    finish?: (correct: boolean) => unknown) {
  if (!result) return false;
  if (result.verdict === "unsure") {
    status.textContent = "待判" + (result.reason ? " · " + result.reason : " · 这份作答目前无法判定。");
    return false;
  }
  if (!finish) return false;
  const correct = result.verdict === "correct";
  status.textContent = (result.method === "ai" ? "AI 核对" : "本地核对") + " · " + (correct ? "答对" : "需要再练") +
    (result.reason ? "　" + result.reason : "");
  controls.append(action("继续",() => finish(correct),"solid"));
  return true;
}

function meaningLesson(c: Card, {date = localDate(), continueWithAI = false, retryAt, inReview, warmup}: LessonOptions) {
  const focus = focusOf(c), stage = stageOf(c) as Stage;
  const question = lessonQuestion(c, lessonPreferences(), undefined, retryAt,reviewCards);
  const transient = warmup || (inReview && retryAt !== undefined);
  const saved = transient ? undefined : restoreLesson(drafts, question);
  const draft: LessonDraft = saved ?? {answer:"", assisted:false, hintShown:false, phase:"answer", variant:false};
  const restored = saved?.recognition;
  const gloss = reviewGloss(focus.translation);
  const answerOf = (value: string) => reviewCards && value === gloss ? focus.translation : value;
  const invalidChoices = restored?.mode === "choice" &&
    (hasEquivalentDistractor(c,focus.translation,(restored.choices ?? []).map(answerOf)) ||
      (reviewCards && restored.choices && new Set(restored.choices.map(reviewGloss)).size !== 4));
  function newState(mode: MeaningMode, recheck = false): RecognitionDraft {
    if (reviewCards) return {mode,phase:"answer",recheck};
    const choices: string[] = mode === "choice" ? meaningChoices(c,focus.translation,cards) : [];
    return choices.length ? {mode:"choice",phase:"answer",choices,recheck} : {mode:"fill",phase:"answer",recheck};
  }
  const retryMode = retryAt === undefined ? undefined : c.course?.history.at(-1)?.meaning?.mode;
  const preference = warmup && meaningMode === "fill" ? "choice" : meaningMode;
  let state = restored ?? newState(!reviewCards && c.reading?.remedial &&
    (c.course?.history.at(-1)?.meaning?.assisted || c.course?.history.at(-1)?.meaning?.guessed) ? "fill" : retryMode ?? preference);
  if (state.mode === "choice" && (invalidChoices || (!reviewCards && !state.choices))) {
    if (state.phase === "feedback") draft.assisted = true;
    draft.answer = "";
    state = newState("choice",true);
  }
  function pending(reason:string): RecognitionDraft {
    return {...state,phase:"ungraded",result:undefined,judgedBy:undefined,answerChange:undefined,reason};
  }
  if (state.phase === "manual" || state.judgedBy === "manual") {
    draft.assisted = true; // Earlier versions displayed the reference while asking for a self-rating.
    state = pending("已保留上次的作答，可重新自动判分。");
  } else if (state.phase === "waiting") state = pending("上次判分已中断，可用原答重试。");
  if (state.mode === "fill" && draft.answer && state.phase !== "answer") {
    const stamp = meaningAnswerStamp(c,draft.answer);
    if (stamp !== state.answerStamp && stamp?.startsWith("revoked:")) {
      draft.assisted ||= state.exposedAt !== undefined;
      state = {...pending("原先接受的写法已撤销，可重新判分。"),answerStamp:stamp};
    }
  }

  modalStart(reviewCards ? warmup ? "今日新词热身" : retryAt === undefined ? "今日复习" : "再认一次" :
    (retryAt === undefined ? "" : "当天回练 · ") + stageNames[stage]);
  body.dataset.study = "true";
  const panel = el("div","lesson-body"), status = el("p","message"), controls = actions();
  const input = el("textarea"); input.value = draft.answer; input.maxLength = 2000;
  status.setAttribute("role","status");
  if (!reviewCards) body.append(el("p","label",focus.title || "我的摘录"));
  body.append(panel,status,controls);
  const note = c.memo?.parts || c.memo?.scene || c.memo?.sentence;
  const part = meaningPart(focus.translation);
  const clue = [part && "词性　" + part + ".", note].filter(Boolean).join("\n");
  const attempt = {id:c.id, due:c.due, stage, context:focus.context, url:focus.url, translation:focus.translation, retryAt,
    ...(reviewCards ? {lightweight:true} : {})};
  const alive = () => panel.isConnected && modal.open;
  let saving = false;
  function persist() {
    draft.recognition = state;
    if (transient) return;
    saveLessonDraft(drafts,date,question,draft);
    localStorage.setItem(draftsKey,JSON.stringify(drafts));
  }
  function update(patch: Partial<RecognitionDraft>) {
    state = {...state,...patch};
    persist();
    draw();
  }
  const attemptKey = () => c.id + ":" + c.due + ":" + state.answeredAt;
  let exposure:Promise<unknown> | undefined;
  let exposureRecorded = false;
  function recordExposure() {
    if (exposureRecorded || state.answeredAt === undefined) return;
    exposureRecorded = true;
    state.exposedAt = Date.now();
    const at = state.exposedAt;
    persist();
    exposure = (warmup ? service("reviewWarmup",{...attempt,at}).then(result => {
      if (result.state !== "warmed") throw Error("这一条热身的释义已更新。");
    }) : service("meaningExposure",{id:c.id,translation:focus.translation,at,question:attemptKey()})).catch(error => {
      if (state.exposedAt === at) { delete state.exposedAt; exposureRecorded = false; persist(); }
      displayError(error);
    });
  }
  async function submit() {
    if (state.phase === "waiting") return;
    draft.answer = input.value.trim();
    if (!meaningKey(draft.answer)) { status.textContent = "先写下你想到的释义。"; input.focus(); return; }
    state.answeredAt ??= Date.now();
    const latest = cards.find(row => row.id === c.id) ?? c;
    const answerStamp = meaningAnswerStamp(latest,draft.answer);
    update({phase:"waiting",answerStamp,reason:undefined});
    const waiting = state;
    try {
      const reply = await verifyWrittenMeaning(c,focus,draft.answer,attempt);
      if (!alive() || state !== waiting) return;
      state = applyMeaningJudge(state,waiting,reply);
      persist(); draw();
    } catch (error) {
      if (!alive() || state !== waiting) return;
      update(pending(ipcErrorMessage(error)));
    }
  }
  async function commitMeaning(issue = false) {
    if (!issue) {
      recordExposure();
      await exposure;
      if (state.answeredAt !== undefined && state.exposedAt === undefined) throw Error("释义展示记录尚未保存，请重试。");
    }
    return service("meaningAttempt",{...attempt,mode:state.mode,answer:draft.answer,
      result:issue ? "issue" : state.result, judgedBy:state.judgedBy, assisted:draft.assisted,
      guessed:state.guessed,answeredAt:state.answeredAt,question:attemptKey(),answerStamp:state.answerStamp ?? null,
      answerChange:state.answerChange,choices:state.choices?.map(answerOf),sourceAccess:draft.sourceAccess});
  }
  let firstMiss: Promise<any> | undefined;
  function saveFirstMiss() {
    if (!reviewCards || !inReview || warmup || retryAt !== undefined || firstMiss || date !== localDate()) return;
    firstMiss = commitMeaning();
    void firstMiss.then(result => {
      if (result.state === "saved") void refresh().catch(displayError);
    },error => {
      firstMiss = undefined;
      if (alive()) status.textContent = "释义已显示。点下一题可重试保存。 " + ipcErrorMessage(error);
    });
  }
  async function finish(issue = false) {
    if (saving || (!issue && state.phase !== "feedback")) return;
    saving = true;
    try {
      const answer: ReviewAnswer = state.result === "correct" ? draft.assisted ? "fuzzy" : "correct" : "miss";
      if (reviewCards && issue) {
        clearTimeout(timer);
        if (firstMiss) await firstMiss;
        if (exposure) await exposure;
        await service("reviewIssue",attempt);
        clearLessonDraft(drafts,question);
        localStorage.setItem(draftsKey,JSON.stringify(drafts));
        await refresh();
        if (!alive()) return;
        if (inReview) nextReview("mastered");
        else {modal.close(); go("library");}
        return;
      }
      if (warmup) {
        recordExposure();
        await exposure;
        if (state.exposedAt === undefined) {
          await refresh();
          if (alive()) {
            const latest = cards.find(card => card.id === c.id);
            if (latest && todayWarmup([latest],Date.now(),true).length) {
              if (focusOf(latest).translation !== focus.translation || focusOf(latest).context !== focus.context)
                return guidedLesson(latest,{date,inReview,warmup});
              throw Error("热身记录尚未保存，请重试。");
            }
            nextReview("mastered");
          }
          return;
        }
        await refresh();
        if (alive()) nextReview(answer);
        return;
      }
      if (inReview && retryAt !== undefined && answer !== "correct" && !issue) {nextReview("miss"); return;}
      if (retryAt === undefined && date !== localDate()) {
        await refresh();
        if (!alive()) return;
        if (!firstMiss && !today().queue.some((row:Card) => row.id === c.id && !row.sourceSupplement && !row.expressionTask)) {startDaily(); return;}
      }
      const result = firstMiss ? await firstMiss : await commitMeaning(issue);
      if (result.state === "check-answer") {
        if (alive()) { draft.assisted = true; update({...pending("这条写法已撤销，请重新判分。"),answerStamp:result.stamp}); }
        return;
      }
      if (result.state === "refresh-question") {
        await refresh();
        if (!alive()) return;
        const latest = cards.find(row => row.id === c.id && row.learning && !needsMeaningCheck(row));
        if (!latest) throw Error("本题已更新，请重新打开练习。");
        meaningLesson(latest,{continueWithAI,retryAt,inReview,warmup,date});
        return;
      }
      clearLessonDraft(drafts,question);
      localStorage.setItem(draftsKey,JSON.stringify(drafts));
      await refresh();
      if (!alive()) return;
      if (inReview && result.state !== "issue") {
        nextReview(answer);
        return;
      }
      const next = () => continueWithAI ? startAIDaily(true) : startDaily();
      if (result.state === "issue") {
        modalStart("题目已标为待检查");
        body.append(markedSentence(focus.context,c.text),actions(action("检查这个义项", () => {
          go("library");
          const row = cards.find(card => card.id === c.id);
          if (row) meaningEditor(row);
        }),action("先做下一题", () => inReview ? nextReview("mastered") :
          retryAt === undefined ? today().queue.length ? next() : dailySummary() : correctionRound(),"solid")));
      } else if (retryAt !== undefined) correctionSummary(result.corrected);
      else if (today().queue.length) await next();
      else dailySummary();
    } finally { saving = false; }
  }
  let choicePending = false, timer: ReturnType<typeof setTimeout> | undefined;
  let keyActions: Record<string,HTMLButtonElement> = {};
  const speech = reviewSpeech(c.text,alive,() => {status.textContent = "英语语音暂时无法播放。";});
  function loadChoices() {
    if (choicePending || state.mode !== "choice" || state.phase !== "answer" || state.choices) return;
    choicePending = true;
    const waiting = state;
    void (async () => {
      try {
        const options: string[] = await service("meaningChoices",{id:c.id,reference:focus.translation});
        if (!alive() || state !== waiting) return;
        if (options.length !== 4) throw Error("可用选项不足。");
        choicePending = false;
        update({choices:options,reason:undefined});
      } catch (error) {
        if (!alive() || state !== waiting) return;
        choicePending = false;
        status.textContent = ipcErrorMessage(error);
        controls.replaceChildren(action("重新加载选项",loadChoices,"solid"),
          action("本题用闪卡",() => changeMode("flashcard"),"minor"));
      } finally {
        choicePending = false;
        if (alive() && state !== waiting && state.mode === "choice" && state.phase === "answer" && !state.choices)
          loadChoices();
      }
    })();
  }
  function changeMode(mode: MeaningMode) {
    if (state.phase !== "answer") return;
    draft.answer = input.value = "";
    state = newState(mode);
    persist();
    draw();
  }
  function grade(result: "correct" | "wrong" | "unknown", value = "", fuzzy = false) {
    if (saving || (state.phase !== "answer" && state.phase !== "flipped")) return;
    draft.answer = value;
    draft.assisted ||= fuzzy;
    update({phase:"feedback",result,judgedBy:"local",answeredAt:state.answeredAt ?? Date.now()});
    if (result !== "correct") {
      if (autoSpeak) speech.speak();
      saveFirstMiss();
    }
  }
  function flip() {
    update({phase:"flipped",answeredAt:Date.now()});
    recordExposure();
  }
  function keyButton(label: string, key: string, run: () => unknown, cls = "outline") {
    const button = action("",run,cls);
    const cap = el("kbd","",key === " " ? "Space" : key);
    cap.setAttribute("aria-hidden","true");
    button.append(el("span","",label),cap);
    keyActions[key] = button;
    return button;
  }
  function drawReview() {
    clearTimeout(timer);
    keyActions = {};
    panel.replaceChildren();
    controls.replaceChildren();
    status.textContent = state.reason || "";
    const sheetTools = el("div","review-tools"), head = el("div","review-head");
    let restoreSoundFocus = false;
    const sound = action("",async () => {
      const previous = autoSpeak;
      autoSpeak = !previous;
      if (autoSpeak) speech.speak();
      else speech.cancel();
      try { await service("meaningPreferences",{autoSpeak}); }
      catch (error) {autoSpeak = previous; throw error;}
      finally {
        if (alive()) {
          draw();
          if (restoreSoundFocus) panel.querySelector<HTMLButtonElement>(".review-tools > button")?.focus();
        }
      }
    },"review-icon");
    sound.setAttribute("aria-label",autoSpeak ? "自动发音已开启，点击静音" : "自动发音已静音，点击开启");
    sound.setAttribute("aria-pressed",String(autoSpeak));
    sound.title = autoSpeak ? "关闭自动发音" : "开启自动发音";
    sound.append(speakerIcon(autoSpeak ? "sound" : "muted"));
    sound.addEventListener("click",() => {restoreSoundFocus = document.activeElement === sound;},true);
    const menu = el("details","review-menu"), menuTrigger = el("summary","review-icon","···");
    menuTrigger.setAttribute("aria-label","更多复习选项");
    const menuItems = el("div","review-menu-items");
    menu.append(menuTrigger,menuItems);
    menu.ontoggle = () => { if (menu.open) clearTimeout(timer); };
    sheetTools.append(sound,menu);
    if (state.phase === "answer") {
      const master = action("已掌握 · 不再复习",async () => {
        const entry = inReview ? reviewSession?.queue[0] : undefined;
        const {token} = await service("reviewMastery",{id:c.id});
        reviewUndo = {id:c.id,token,text:c.text,entry};
        clearLessonDraft(drafts,question);
        localStorage.setItem(draftsKey,JSON.stringify(drafts));
        await refresh();
        if (alive()) {
          if (inReview) nextReview("mastered");
          else dailySummary();
        }
      });
      const format = el("select");
      for (const [value,label] of [["choice","四选一"],["flashcard","翻面闪卡"],["fill","填释义"]]) {
        const option = el("option","",label);
        option.value = value;
        format.append(option);
      }
      format.value = state.mode;
      format.onchange = () => changeMode(format.value as MeaningMode);
      menuItems.append(master,inputLabel("切换本题题型",format),
        action("这题先放一下",() => {
          if (inReview) nextReview("skip");
          else modal.close();
        }),action("题目有问题",() => finish(true)));
    } else {
      if (state.phase === "feedback" && state.result === "correct" && state.mode === "choice" && !state.guessed)
        menuItems.append(action("这次是猜的",() => {draft.assisted = true; update({guessed:true});}));
      menuItems.append(action("题目有问题",() => finish(true)));
    }
    head.append(memoryStrength(c.reading?.interval),sheetTools);
    panel.append(head);
    const standalone = focus.context.trim() === c.text.trim();
    const term = el("div",standalone ? "review-term standalone" : "review-term");
    const title = el("h3","",c.text);
    title.lang = "en";
    const play = action("",speech.speak,"review-icon");
    play.setAttribute("aria-label","播放发音");
    play.title = "播放发音（R）";
    play.append(speakerIcon("play"));
    keyActions.r = play;
    term.append(title,play);
    panel.append(term);
    if (!standalone) {
      panel.append(markedSentence(focus.context,c.text));
      if (focus.url) panel.append(sourceButton(focus.url,() => {
        draft.sourceAccess = "opened";
        persist();
      },focus.videoRange));
    }
    if (state.phase === "answer") {
      if (state.mode === "choice") {
        const choices = el("div","review-choices");
        choices.setAttribute("role","group");
        choices.setAttribute("aria-label","选择释义");
        if (state.choices) {
          state.choices.forEach((choice,index) => {
            const value = answerOf(choice);
            choices.append(keyButton(reviewGloss(choice),String(index + 1),
              () => grade(value === focus.translation ? "correct" : "wrong",value),"review-slip"));
          });
          panel.append(choices);
        } else {
          status.textContent = "正在加载离线选项…";
          loadChoices();
        }
        controls.append(keyButton("不认识","0",() => grade("unknown"),"minor"));
      } else if (state.mode === "flashcard") {
        controls.append(keyButton("显示释义"," ",flip,"solid"));
        keyActions.Enter = keyActions[" "];
      } else {
        const check = action("核对释义",submit,"solid");
        panel.append(inputLabel("填写释义",input));
        input.onkeydown = event => {
          if (event.key === "Enter" && !event.isComposing && !event.shiftKey) {event.preventDefault(); check.click();}
        };
        controls.append(check,keyButton("不认识","0",() => grade("unknown"),"minor"));
      }
      if (state.mode === "flashcard") keyActions["0"] = action("不认识",() => grade("unknown"));
    } else if (state.phase === "flipped" || state.phase === "feedback") {
      const revealed = el("div","review-reveal");
      const result = state.phase === "flipped" ? "释义" : state.result === "correct" ?
        draft.assisted ? "借助提示认出" : "答对" : state.result === "wrong" ? "再记一次" : "还没记住";
      revealed.setAttribute("role","status");
      revealed.setAttribute("aria-label",result + " " + gloss);
      revealed.append(el("p","review-verdict",result),el("p","review-gloss",gloss));
      if (state.phase === "feedback" && draft.answer && state.result === "wrong")
        revealed.append(el("p","small",`你的作答 ${reviewGloss(draft.answer)}`));
      if (standalone && connectionLabel !== "本地学习") {
        const example = el("p","quote");
        example.hidden = true;
        const generate = action("AI 补一句例句",async () => {
          clearTimeout(timer);
          const {sentence:line} = await service("newExample",c.id);
          if (!revealed.isConnected || !alive()) return;
          if (!line.includes(c.text)) throw Error("例句里没有保留这个表达，可重试。");
          example.textContent = line.trim();
          example.hidden = false;
        },"minor");
        revealed.append(generate,example);
      }
      panel.append(revealed);
      if (state.phase === "flipped") {
        controls.append(keyButton("忘了","1",() => grade("unknown"),"review-slip"),
          keyButton("模糊","2",() => grade("correct",focus.translation,true),"review-slip"),
          keyButton("认识","3",() => grade("correct",focus.translation),"solid"));
        keyActions["0"] = keyActions["1"];
      } else {
        recordExposure();
        if (state.answerChange === "ai-add") controls.append(action("撤销加入可接受答案",()=> update({answerChange:"suppress"}),"minor"));
        const label = inReview ? "下一题" : retryAt !== undefined || today().queue.length <= 1 ? "完成" : "下一题";
        const next = keyButton(label,"Enter",() => finish(),"solid");
        keyActions[" "] = next;
        if (autoAdvance && state.result === "correct" && !draft.assisted && !state.answerChange) {
          timer = setTimeout(() => {if (alive()) next.click();},800);
        }
      }
    } else if (state.phase === "waiting") {
      status.textContent = "正在核对释义…";
    } else {
      panel.append(el("p","small",draft.answer));
      controls.append(action("重试判分",submit,"solid"),action("修改答案",() => {
        update({phase:"answer",answeredAt:undefined,reason:undefined});
        input.focus();
      }),action("先做下一题",() => inReview ? nextReview("skip") : modal.close(),"minor"));
    }
    if (keyActions["0"]) keyActions.n = keyActions["0"];
    if (state.mode === "fill" && state.phase === "answer") input.focus({preventScroll:true});
    else panel.focus({preventScroll:true});
  }
  function draw() {
    if (reviewCards) {drawReview(); return;}
    panel.replaceChildren(markedSentence(focus.context,c.text));
    controls.replaceChildren();
    status.textContent = state.reason || (state.recheck && state.phase === "answer" ? "题目内容已更新，请按当前原句核对。" : "");
    if (stage === "maintain" && focus.url) {
      panel.append(sourceButton(focus.url,() => {if (alive() && !saving) {draft.sourceAccess = "opened"; persist(); draw();}}));
      if (draft.sourceAccess === "opened") panel.append(action("用保存的原句作答",() => {draft.sourceAccess = "saved"; persist(); draw();},"minor"));
    }
    pronunciation(panel,c.text);
    const hasAnswer = (line:string) => line.toLocaleLowerCase().includes(focus.translation.toLocaleLowerCase());
    for (const [line,hidden] of [[focus.contextBefore,focus.contextBeforeHint],[focus.contextAfter,focus.contextAfterHint]]) {
      if (line && (draft.hintShown || (!hidden && !hasAnswer(line)))) panel.append(el("p","small quote",line));
    }
    if (draft.hintShown && clue) panel.append(el("p","small quote",clue));
    if (state.phase === "answer") {
      if (state.mode === "choice") {
        panel.append(el("p","", "选择 “" + c.text + "” 在这句里的释义。"));
        const options = actions();
        for (const choice of state.choices ?? []) options.append(action(choice, () => {
          state.answeredAt = Date.now();
          draft.answer = choice;
          update({phase:"feedback",result:choice === focus.translation ? "correct" : "wrong",judgedBy:"local"});
        },"word-choice"));
        panel.append(options);
      } else {
        const check = action("核对释义",submit,"solid");
        panel.append(inputLabel("填写 “" + c.text + "” 在这句里的释义",input));
        input.onkeydown = event => {
          if (event.key === "Enter" && !event.isComposing && !event.shiftKey) {event.preventDefault(); check.click();}
        };
        controls.append(check);
        const choices = meaningChoices(c,focus.translation,cards);
        if (choices.length) controls.append(action("给我选项",() => {
          draft.assisted = true;
          update({mode:"choice",choices});
        },"minor"));
      }
      if ((clue || focus.contextBefore || focus.contextAfter) && !draft.hintShown) controls.append(action("提示", () => {
        draft.hintShown = true; draft.assisted = true; update({});
      }));
      controls.append(action("不知道", () => {
        state.answeredAt = Date.now(); draft.answer = ""; update({phase:"feedback",result:"unknown",judgedBy:"local"});
      }));
      const nextMode = meaningMode === "choice" ? "fill" : "choice";
      controls.append(action("下题改用" + (nextMode === "choice" ? "选释义" : "填释义"),async () => {
        await service("meaningPreferences",{mode:nextMode});
        await refresh();
        if (!alive() || saving || state.phase !== "answer") return;
        draw();
        status.textContent = "已保存，从下一题生效。";
      },"minor"));
    } else {
      panel.append(el("p","small", "你的作答　" + (draft.answer || "不知道")));
      if (state.phase === "waiting") {
        status.textContent = "正在自动核对释义…";
      } else if (state.phase === "ungraded") {
        panel.append(el("p","","待判分 · 本次尚未计入成绩"));
        controls.append(action("重试判分",submit,"solid"),action("修改答案",() => {
          update({phase:"answer",answeredAt:undefined,reason:undefined});
          input.focus();
        }));
        const options = meaningChoices(c,focus.translation,cards);
        if (options.length) controls.append(action("改做选义",() => {
          draft.assisted = true; draft.answer = "";
          update({mode:"choice",phase:"answer",choices:options,reason:undefined,answeredAt:undefined});
        }));
        const another:Card | undefined = retryAt === undefined && today().queue.find((row:Card) => row.id !== c.id);
        controls.append(action(another ? "暂放，先做下一题" : "保存作答，稍后继续",() => {
          if (another) guidedLesson(another,{date:localDate(),continueWithAI});
          else {modal.close(); go("read");}
        },"minor"));
      } else if (state.phase === "feedback") {
        recordExposure();
        panel.append(el("p","trans","正确释义　" + focus.translation));
        panel.append(el("p","",state.result === "correct" ? draft.assisted ? "答对 · 用过提示" : "答对" :
          state.result === "wrong" ? "答错" : "本题没有答出"));
        if (state.result === "correct" && !state.guessed) panel.append(action("这次是猜的",() => update({guessed:true}),"minor"));
        if (state.result === "wrong" && c.encounters?.length) {
          panel.append(el("p","small","对照两句，看看是否是同一义项。"));
          const other = [c,...c.encounters].find(e => e.context !== focus.context);
          if (other) panel.append(markedSentence(other.context,c.text));
        }
        if (state.guessed) panel.append(el("p","small","猜中 · 明天无选项回想"));
        if (state.answerChange === "ai-add") {
          panel.append(el("p","small","确认后加入这个义项的可接受答案。"),action("撤销加入", () =>
            update({answerChange:"suppress"}),"minor"));
        }
        controls.append(action(retryAt !== undefined || today().queue.length <= 1 ? "完成" : "下一题", () => finish(),"solid"));
      }
    }
    if (retryAt === undefined && state.phase === "answer") {
      const another:Card | undefined = today().queue.find((row:Card) => row.id !== c.id);
      if (another) controls.append(action("这题先放一下",() => guidedLesson(another,{date:localDate(),continueWithAI}),"minor"));
    }
    controls.append(action("题目有问题 · 这句是另一个意思",() => finish(true),"minor"));
  }
  input.oninput = () => {draft.answer = input.value; persist();};
  if (reviewCards) {
    body.classList.add("review-sheet");
    controls.classList.add("review-actions");
    panel.tabIndex = -1;
    function handleKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | undefined;
      if (!alive() || event.isComposing || event.repeat || event.altKey || event.metaKey || event.ctrlKey ||
        target?.closest("input,textarea,select,[contenteditable],.review-menu")) return;
      if (event.key === "Escape") clearTimeout(timer);
      if (event.key === " " || event.key === "Enter") {
        clearTimeout(timer);
        if (target?.closest("button,summary,a")) return;
      }
      const button = keyActions[event.key.toLowerCase() === "enter" ? "Enter" : event.key.toLowerCase()];
      if (!button) return;
      event.preventDefault();
      clearTimeout(timer);
      button.click();
    }
    modal.addEventListener("keydown",handleKey);
    stopReviewControls = () => {
      modal.removeEventListener("keydown",handleKey);
      clearTimeout(timer);
      speech.cancel();
    };
    masteryToast();
  }
  persist(); draw();
  if (!warmup && retryAt === undefined) void service("showPrompt",{id:c.id,context:focus.context}).catch(displayError);
  if (reviewCards && autoSpeak) speech.speak();
  if (state.phase === "answer" && state.mode === "fill") input.focus();
  render();
}

function sourceLesson(card: Card, review: SourceReview, {continueWithAI = false,inReview}: LessonOptions) {
  const focus = focusOf(card), question = lessonQuestion(card,lessonPreferences());
  const date = localDate();
  const draft = restoreLesson(drafts,question) ?? {answer:"",assisted:false,hintShown:false,phase:"answer",variant:false};
  if (draft.phase === "revealed" && (!draft.checkedAnswer || draft.checkedAnswer.verdict === "unsure")) draft.assisted = true;
  modalStart("来源补练 · " + modeNames[review.mode]);
  body.dataset.study = "true";
  const panel = el("div","lesson-body"), controls = actions(), status = el("p","message");
  const input = el("input"); input.value = draft.answer; input.maxLength = 2000;
  input.autocomplete = "off"; input.spellcheck = false;
  status.setAttribute("role","status");
  body.append(el("p","label",focus.title || "我的摘录"),panel,status,controls);
  let saving = false;
  const verifier = answerVerifier(input,status,() => panel.isConnected && modal.open);
  function remember() {
    draft.answer = input.value;
    saveLessonDraft(drafts,date,question,draft);
    localStorage.setItem(draftsKey,JSON.stringify(drafts));
  }
  async function finish(result: "solo" | "help") {
    if (saving) return;
    saving = true;
    try {
      await service("sourceLesson",{id:card.id,...review,meaning:focus.translation,answer:input.value,result});
      clearLessonDraft(drafts,question);
      localStorage.setItem(draftsKey,JSON.stringify(drafts));
      await refresh();
      if (!panel.isConnected || !modal.open) return;
      if (inReview) {nextReview(result === "solo" ? "correct" : "fuzzy"); return;}
      modalStart(result === "solo" ? "已完成来源补练" : "明天再练这处来源");
      body.append(markedSentence(review.context,card.text),el("p","trans",focus.translation));
      const next = () => continueWithAI ? startAIDaily(true) : startDaily();
      if (today().queue.length) body.append(action("继续下一条",next,"solid"));
      else body.append(action("查看今日结果",dailySummary,"solid"));
    } finally {saving = false;}
  }
  function applySourceFeedback(aided: boolean, checked?: PracticeFeedback) {
    if (saving) return;
    verifier.cancel();
    draft.assisted ||= aided;
    setPracticeFeedback(draft,checked);
    remember(); draw();
    if (draft.phase === "revealed") void exposeCard(card,"source-lesson").catch(displayError);
  }
  function draw() {
    panel.replaceChildren(); controls.replaceChildren(); status.textContent = "";
    if (draft.phase === "revealed") {
      panel.append(markedSentence(review.context,card.text),el("p","trans",focus.translation));
      if (draft.answer && draft.checkedAnswer) panel.append(el("p","small","你的作答　" + draft.answer));
      if (showPracticeResult(draft.checkedAnswer,status,controls,correct => finish(correct && !draft.assisted ? "solo" : "help"))) return;
      controls.append(action("用过提示后再答",() => {
        draft.assisted = true; draft.phase = "answer"; draft.checkedAnswer = undefined;
        remember(); draw(); input.focus();
      },"solid"),action("安排回练",()=>finish("help")),action("稍后继续",()=>modal.close(),"minor"));
      return;
    }
    if (draft.checkedAnswer?.verdict === "unsure") showPracticeResult(draft.checkedAnswer,status,controls);
    if (review.mode === "spell") {
      panel.append(el("p","quote",cloze({text:card.text,context:review.context})),
        el("p","trans",cloze({text:card.text,context:focus.translation}) || focus.translation),inputLabel("还原当时的英文",input));
      const check = action("核对写法",() => {
        if (!input.value.trim()) {status.textContent = "先写下你想到的英文。";return;}
        return sameEnglish(input.value,card.text) ? finish(draft.assisted ? "help" : "solo") : applySourceFeedback(true,{verdict:"wrong",method:"local"});
      },"solid");
      input.onkeydown = e => {if (e.key === "Enter" && !e.isComposing) check.click();};
      controls.append(check);
    } else {
      panel.append(review.mode === "listen" ? el("p","","从保存的时间点回听，再填写这处的释义。") :
        markedSentence(review.context,card.text),sourceButton(review.url,undefined,focus.videoRange),inputLabel("填写这里的释义",input));
      const source = {context:review.context,url:review.url,translation:focus.translation};
      const submit = action("核对释义",() => verifier.check(written => verifyWrittenMeaning(card,source,written,{sourceMode:review.mode}),
        result => applySourceFeedback(false,result)),"solid");
      input.onkeydown = event => { if (event.key === "Enter" && !event.isComposing) submit.click(); };
      controls.append(submit);
    }
    controls.append(action("需要看答案",()=>applySourceFeedback(true)));
    if (draft.checkedAnswer?.verdict === "unsure") controls.append(action("稍后继续",()=>modal.close(),"minor"));
  }
  input.oninput = () => {
    if (draft.checkedAnswer?.verdict === "unsure") {delete draft.checkedAnswer; status.textContent = "";}
    remember();
  };
  remember(); draw();
}

function guidedLesson(c: Card, options: LessonOptions = {}) {
  const {task, date = localDate(), continueWithAI = false, retryAt, inReview, warmup} = options;
  if (warmup) return meaningLesson(c,options);
  if (c.expressionTask && retryAt === undefined) {
    openExpressionLesson(c,expressionHooks(),{planned:true,next:() => {
      if (inReview) return nextReview("completed");
      if (!today().queue.length) {dailySummary();return;}
      return continueWithAI ? startAIDaily(true) : startDaily();
    },skip:() => {
      if (inReview) return nextReview("skip");
      const next = (today().queue as Card[]).find(card=>card.id !== c.id);
      if (next) guidedLesson(next,{continueWithAI});
      else modal.close();
    }});
    return;
  }
  const focus = focusOf(c), stage = stageOf(c) as Stage;
  if (c.sourceSupplement) { sourceLesson(c, c.sourceSupplement, options); return; }
  const oldQuestion = lessonQuestion(c,lessonPreferences(),task,retryAt);
  const oldWritingDraft = reviewCards && !oldQuestion.recognitionGroup && Boolean(restoreLesson(drafts,oldQuestion));
  if (isRecognition(c,stage,reviewCards && !oldWritingDraft)) { meaningLesson(c, options); return; }
  const question = lessonQuestion(c, lessonPreferences(), task, retryAt);
  modalStart((retryAt !== undefined ? "当天回练 · " : "") + stageNames[stage]);
  body.dataset.study = "true";
  const slate = el("div", "lesson-body"), feedback = el("p", "message"), controls = el("div", "actions");
  feedback.setAttribute("role", "status");
  body.append(el("p", "label", (task ? "AI 日课" : "本地练习") + " · " + (focus.title || "我的摘录")));
  if (task) body.append(el("p", "coach-question", task.question));
  else body.append(el("p", "small", lessonReason(c)));
  body.append(slate, feedback, controls);

  const draft: LessonDraft = restoreLesson(drafts, question) ?? {
    answer: "", assisted: legacyExposure?.date === date && legacyExposure.keys.includes(JSON.stringify([c.id, c.due, stage])),
    hintShown: false, phase: "answer", variant: false,
  };
  if (draft.hintShown || draft.sketchShown || draft.captionsShown || draft.aiFeedback ||
      (draft.phase === "revealed" && (!draft.checkedAnswer || draft.checkedAnswer.verdict === "unsure"))) draft.assisted = true;
  const answer = el("textarea"); answer.maxLength = 1600; answer.value = draft.answer;
  const word = deck(c) === "words";
  let locked = false;
  const verifier = answerVerifier(answer,feedback,() => slate.isConnected && modal.open && !locked);
  function remember() {
    draft.answer = answer.value;
    saveLessonDraft(drafts, date, question, draft);
    localStorage.setItem(draftsKey, JSON.stringify(drafts));
  }
  async function save(outcome: Outcome) {
    if (locked) return;
    locked = true;
    try {
      const confirmationDate = localDate();
      if (retryAt === undefined && confirmationDate !== date) {
        await refresh();
        if (!slate.isConnected || !modal.open) return;
        const first = today().queue[0] as Card | undefined;
        if (first?.id !== c.id || first.sourceSupplement || first.expressionTask) {startDaily(); return;}
      }

      const result = await service(retryAt === undefined ? "lesson" : "correction", {id:c.id, due:c.due, date:confirmationDate, stage, context:focus.context, url:focus.url,
        translation:focus.translation, outcome, answer:answer.value, variant:draft.variant, retryAt,sourceAccess:draft.sourceAccess});
      clearLessonDraft(drafts, question);
      localStorage.setItem(draftsKey, JSON.stringify(drafts));
      await refresh();
      if (!slate.isConnected || !modal.open) return;
      if (retryAt !== undefined) { correctionSummary(result.corrected); return; }
      if (inReview) {nextReview(outcome === "independent" ? "correct" : "fuzzy"); return;}
      if (!today().queue.length) { dailySummary(); return; }
      modalStart("这一条学完了");
      body.append(el("h3", "english-heading", c.text), el("p", "", outcomeNames[outcome] + " · 下次" + stageNames[result.stage as Stage]),
        el("p", "small", "安排在 " + new Date(result.due).toLocaleString("zh-CN", {month:"long",day:"numeric",hour:"2-digit",minute:"2-digit"})));
      if (task) body.append(el("p", "quote", "出题所据原文　" + task.evidence));
      const next = today().queue[0];
      if (next) body.append(action("继续下一条", () => continueWithAI ? startAIDaily(true) : startDaily(), "solid"));
      body.append(action("稍后继续", () => { modal.close(); go("read"); }));
    } finally { locked = false; }
  }

  function change(update: () => void) {
    if (locked) return;
    verifier.cancel();
    update();
    remember();
    draw();
  }
  const stuck = () => action("没想起来", () => change(() => {
    draft.assisted = true;
    draft.phase = "stuck";
    void exposeCard(c,"legacy-stuck").catch(displayError);
  }));
  const retryAfterReference = () => action("用过提示后再答", () => {
    change(() => {draft.phase = "answer"; draft.assisted = true; draft.variant = false; delete draft.checkedAnswer;});
    answer.focus();
  },"solid");
  const leavePending = () => action("稍后核对", () => modal.close(), "minor");
  function applyCheck(result: PracticeFeedback, variant = false) {
    change(() => {
      setPracticeFeedback(draft,result);
      draft.variant = variant;
    });
    if (draft.phase === "revealed") void exposeCard(c,"legacy-feedback").catch(displayError);
  }
  function draw() {
    slate.replaceChildren();
    controls.replaceChildren();
    feedback.textContent = "";
    answer.readOnly = draft.phase === "revealed";
    answer.onkeydown = null;
    if (draft.checkedAnswer?.verdict === "unsure") showPracticeResult(draft.checkedAnswer,feedback,controls);
    if (draft.phase === "stuck") {
      if (word) slate.append(wordNotes(c));
      else {
        slate.append(el("h3", "english-heading", c.text), el("p", "quote", focus.context), el("p", "trans", focus.translation));
        const clue = c.memo?.parts || wordParts(c.text) || c.memo?.scene;
        if (clue) slate.append(el("p", "small", clue));
        if (c.memo?.sentence) slate.append(el("p", "trans", "我的例句　" + c.memo.sentence));
      }
      controls.append(action(retryAt !== undefined ? "留到下次" : "明天重新练这一项", () => save("forgot"), "solid"));
      return;
    }
    const hint = action(level.startsWith("A") ? "给我一点提示" : "需要提示", () => change(() => {
      draft.assisted = true;
      draft.hintShown = true;
    }));
    const showAid = () => {
      if (draft.hintShown) {
        const note = c.memo?.scene || c.memo?.parts;
        const cue = stage === "rebuild" ? "首字母 " + c.text[0] + " · " + c.text.split(/\s+/).length + " 个词" : focus.translation;
        slate.append(el("p", "trans", task ? task.hint : [note,cue].filter(Boolean).join("　")));
      }
      if (draft.aiFeedback) {
        const result = draft.aiFeedback;
        slate.append(el("p", "trans", result.note), el("p", "small", "你的用词　" + result.writtenEvidence + "　·　原文　" + result.sourceEvidence));
      }
    };
    const checkAnswer = (check: () => unknown, label: string) => {
      controls.append(action(label, check, "solid"));
      if (!draft.hintShown) controls.append(hint);
      controls.append(stuck());
    };
    if (stage === "recall" || stage === "maintain") {
      slate.append(markedSentence(focus.context, c.text),
        el("p", "", task ? "回想 “" + c.text + "” 在这里的用法。" : "这里的 “" + c.text + "” 是什么意思？"));
      if (stage === "maintain" && focus.url) {
        const location = actions(sourceButton(focus.url,() => {
          if (modal.open && slate.isConnected && !locked) change(() => {draft.sourceAccess = "opened";});
        }));
        if (draft.sourceAccess === "opened") location.append(action("用保存的原句作答",() => change(() => {draft.sourceAccess = "saved";}),"minor"));
        slate.prepend(location);
      }
      const paraphrase = level.startsWith("C");
      if (level.startsWith("A") && c.memo?.sketch) {
        if (draft.sketchShown) {
          const pad = sketchPad(c.memo.sketch);
          pad.canvas.inert = true;
          slate.append(pad.canvas);
        } else if (draft.phase === "answer") slate.append(action("看我画过的记忆图", () => change(() => {
          draft.assisted = true;
          draft.sketchShown = true;
        })));
      }
      if (word) pronunciation(slate, c.text);
      showAid();

      if (draft.phase === "revealed") {
        slate.append(el("p", "trans", focus.translation));
        if (draft.answer && draft.checkedAnswer) slate.append(el("p","small","你的作答　" + draft.answer));
        if (showPracticeResult(draft.checkedAnswer,feedback,controls,correct => save(correct ? submissionOutcome(draft) : "forgot"))) return;
        controls.append(retryAfterReference(),leavePending());
      } else {
        slate.append(inputLabel(paraphrase ? "用自己的英语解释这里的意思" : "填写这里的释义",answer));
        const submit = action("核对释义",() => verifier.check(written => verifyWrittenMeaning(c,focus,written,{due:c.due,stage,retryAt}),
          result => applyCheck(result)),"solid");
        answer.onkeydown = event => {
          if (event.key === "Enter" && !event.isComposing && !event.shiftKey) {event.preventDefault(); submit.click();}
        };
        controls.append(submit);
        if (!draft.hintShown) controls.append(hint);
        controls.append(stuck(),action("查看参考释义",() => {
          change(() => {draft.phase = "revealed"; draft.assisted = true; delete draft.checkedAnswer;});
          void exposeCard(c,"legacy-reference").catch(displayError);
        },"minor"));
        if (draft.checkedAnswer?.verdict === "unsure") controls.append(leavePending());
      }
    } else if (stage === "rebuild") {
      const isVideo = focus.url && (videoId(focus.url) || new URL(focus.url).hash.startsWith("#t="));
      const gap = cloze({text:c.text, context:focus.context}) || "根据释义还原收录时的英文。";
      if (isVideo && focusGoal !== "reading") {
        slate.append(sourceButton(focus.url), el("p", "", "回听原声，写出对应下面释义的英文。"));
        if (draft.captionsShown) slate.append(el("p", "quote", gap));
        else slate.append(action("借助字幕", () => change(() => {
          draft.assisted = true;
          draft.captionsShown = true;
        })));
      } else slate.append(el("p", "quote", gap));
      slate.append(el("p", "trans", focus.translation), inputLabel("写出收录的英文", answer));
      showAid();
      checkAnswer(async () => {
        if (!answer.value.trim()) { feedback.textContent = "请先试着写下英文。"; return; }
        if (!sameEnglish(answer.value, c.text)) {
          draft.assisted = true;
          remember();
          feedback.textContent = "与收录的写法不同。可以调整答案，或查看原句。";
          return;
        }
        await save(submissionOutcome(draft));
      }, "核对英文");
    } else {
      slate.append(el("h3", "english-heading", c.text),
        inputLabel(task ? "用这个表达写下我的英文" : "想起今天的一件事，用这个表达写一句英文", answer));
      showAid();
      if (draft.phase === "revealed") {
        slate.append(el("p", "quote", focus.context), el("p", "trans", focus.translation));
        if (showPracticeResult(draft.checkedAnswer,feedback,controls,correct => save(correct ? submissionOutcome(draft) : "forgot"))) {
          if (draft.checkedAnswer?.verdict === "wrong") controls.append(retryAfterReference());
          return;
        }
        controls.append(retryAfterReference(),leavePending());
      } else {
        const valid = (written: string) => (written.match(/[a-z]+/gi) || []).length >= 2 && !sameEnglish(written,focus.context);
        const invalid = "请用这个表达另写一句英文。";
        checkAnswer(() => verifier.check(async written => {
          const result: {verdict: PracticeFeedback["verdict"]; note: string} = await service("coachFeedback",{id:c.id,due:c.due,date,
            answer:written,grade:true,retryAt});
          return {verdict:result.verdict,reason:result.note,method:"ai"};
        }, result => applyCheck(result,result.verdict === "correct" && !usesTarget(answer.value,c.text)),valid,invalid),"提交造句");
        controls.append(action("查看原句用法",() => {
          change(() => {draft.phase = "revealed"; draft.assisted = true; delete draft.checkedAnswer;});
          void exposeCard(c,"legacy-example").catch(displayError);
        },"minor"));
        if (draft.checkedAnswer?.verdict === "unsure") controls.append(leavePending());
      }
    }
  }
  answer.oninput = () => {
    if (draft.checkedAnswer?.verdict === "unsure") {delete draft.checkedAnswer; feedback.textContent = "";}
    if (draft.aiFeedback) {
      delete draft.aiFeedback;
      draw();
      answer.focus();
    }
    remember();
  };
  remember();
  draw();
  render();
}

function dailyView() {
  const head = el("div", "heading");
  head.append(el("h1", "", "生活小练"));
  view.append(head);
  const compare = el("section","record");
  compare.append(el("h2","","易混词对照"),action("从表达库选两个义项",()=>expressionComparison(expressionHooks()),"solid"));
  view.append(compare);
  for (const mode of Object.keys(challenges) as Challenge[]) {
    const pool = materials(cards.filter(c => !c.pendingMeaning), mode), config = challenges[mode];
    const section = el("section", "record");
    section.append(el("h2", "", config.name), el("p", "", pool.length ? config.prompt : config.empty));
    if (pool.length) {
      const count = Math.min(3, pool.length);
      section.append(action("开始练习 · " + count + " 题", () => challengeRound(mode, shuffle(pool).slice(0, count)), "solid"));
    }
    view.append(section);
  }
}
function challengeRound(mode: Challenge, round: Material[]) {
  let at = 0, completed = 0;
  const show = () => {
    modalStart(challenges[mode].name);
    if (at === round.length) {
      body.append(el("p", "quote", "本轮完成 " + completed + " / " + round.length + " 题"),
        action("结束小练", () => modal.close(), "solid"));
      return;
    }
    const item = round[at];
    body.append(el("p", "small", [String(at + 1) + " / " + round.length, item.source, item.stamp].filter(Boolean).join(" · ")),
      el("p", "", challenges[mode].prompt));
    const task = el("div"), feedback = el("p", "message"), footer = el("div", "actions");
    feedback.setAttribute("role", "status");
    body.append(task, feedback, footer);
    const advance = (done: boolean) => {
      if (done) completed++;
      at++;
      show();
    };
    function checked(message: string) {
      feedback.textContent = message;
      footer.replaceChildren(action(at + 1 === round.length ? "查看本轮结果" : "下一题", () => advance(true), "solid"));
    }
    const skip = action("跳过", () => advance(false), "minor");
    if (mode === "order") {
      const pieces = chunks(item.line), bank = el("div", "tile-bank"), answer = el("div", "tile-answer");
      const indices = shuffle(pieces.map((_, i) => i));
      if (indices.map(i => pieces[i]).join(" ") === pieces.join(" ")) {
        const other = indices.findIndex(i => pieces[i] !== pieces[indices[0]]);
        if (other !== -1) [indices[0], indices[other]] = [indices[other], indices[0]];
      }
      const picked: number[] = [];
      const draw = () => {
        bank.replaceChildren();
        answer.replaceChildren();
        feedback.textContent = "";
        if (!picked.length) answer.append(el("span", "small", "按原句顺序选词，点已选词可撤回。"));
        for (const i of indices) {
          const tile = action(pieces[i], () => { picked.push(i); draw(); }, "word-tile");
          tile.disabled = picked.includes(i);
          bank.append(tile);
        }
        picked.forEach((i, pos) => answer.append(action(pieces[i], () => { picked.splice(pos, 1); draw(); }, "word-tile chosen")));
      };
      task.append(el("p", "small", "收录时的释义　" + item.cue), answer, bank);
      draw();
      footer.append(action("核对顺序", () => {
        if (picked.length < pieces.length) { feedback.textContent = "还有词块没有放进句子。"; return; }
        const first = picked.findIndex((id, pos) => pieces[id] !== pieces[pos]);
        if (first !== -1) { feedback.textContent = "第 " + (first + 1) + " 块和收录的顺序不同。"; return; }
        task.replaceChildren(el("p", "quote", item.line));
        checked("拼回了收录时的原句。");
      }, "solid"), action("查看原句", () => {
        task.replaceChildren(el("p", "quote", item.line));
        feedback.textContent = "已查看答案。可以遮住原句再拼一次。";
        footer.replaceChildren(action("再拼一次", show, "solid"), skip);
      }), skip);
    } else if (mode === "listen") {
      const input = el("textarea");
      input.maxLength = 2500; input.spellcheck = false; input.autocomplete = "off";
      const replay = action("打开视频，回听这一句", () => service("open", item.url));
      task.append(replay, inputLabel("我听到的英文", input));
      footer.append(action("对照字幕", () => {
        if (!input.value.trim()) { feedback.textContent = "先写下听到的部分。"; return; }
        const comparison = compareDictation(input.value, item.line);
        input.readOnly = true;
        task.append(el("p", "small", "收藏时的字幕"), el("p", "quote", item.line));
        checked(comparison);
        footer.append(action("再听写一次", show));
      }, "solid"), skip);
    } else {
      const goals = ["追问一个细节", "说说自己的看法", "分享相似经历"];
      const goal = el("select"), input = el("textarea");
      for (const g of goals) goal.append(el("option", "", g));
      goal.value = goals.includes(item.card.memo?.replyGoal || "") ? item.card.memo!.replyGoal! : goals[0];
      input.maxLength = 1600;
      input.value = item.card.memo?.reply || "";
      const prompts = ["What happened after…?", "I agree with… because…", "Something similar happened when…"];
      const hint = el("details");
      hint.append(el("summary", "", "看一句起头提示"));
      const example = el("p", "", prompts[goal.selectedIndex]);
      hint.append(example);
      goal.onchange = () => { example.textContent = prompts[goal.selectedIndex]; };
      task.append(el("p", "quote", item.line), inputLabel("我想怎样回应", goal), hint, inputLabel("我的英文回应", input));
      footer.append(action("保存到这张卡", async () => {
        const reply = input.value.trim(), replyGoal = goal.value;
        if (!/[a-z]/i.test(reply)) { feedback.textContent = "先写一句自己的英文回应。"; return; }
        skip.disabled = true;
        try {
          await service("memo", {id: item.card.id, fields: {reply, replyGoal}});
        } finally { skip.disabled = false; }
        item.card.memo = { ...item.card.memo, reply, replyGoal };
        await refresh();
        input.readOnly = true; goal.disabled = true;
        checked("这条回应已保存到本地卡片。");
      }, "solid"), skip);
    }
  };
  show();
}

function capturePreferences() {
  const section = el("section", "capture-preferences");
  const enable = el("input"), refine = el("input"), shortcut = el("input"), status = el("p","small");
  enable.type = refine.type = "checkbox";
  shortcut.maxLength = 80;
  shortcut.spellcheck = false;
  status.setAttribute("role","status");
  const toggle = (input: HTMLInputElement, label: string) => {
    const node = el("label","variant-check");
    node.append(input,document.createTextNode(label));
    return node;
  };
  const apply = (value: CaptureOptions & {warning?:string}) => {
    if (!value) return;
    enable.checked = value.enabled;
    refine.checked = value.refine;
    shortcut.value = value.shortcut;
    status.textContent = value.warning || "已保存速记设置。";
    save.disabled = false;
  };
  const save = action("保存速记设置", () => service("captureOptions", {
    enabled:enable.checked, refine:refine.checked, shortcut:shortcut.value,
  }).then(apply));
  save.disabled = true;
  section.append(el("h3","","剪贴板速记"),toggle(enable,"启用全局速记快捷键"),
    inputLabel("全局快捷键",shortcut),toggle(refine,"连接 AI 后，收录时自动补齐或精简词义"),save,status);
  body.append(section,el("hr","divider"));
  void service("captureOptions").then(value => {
    apply(value);
    if (value && !value.warning) status.textContent = "";
  }).catch(error => { status.textContent = ipcErrorMessage(error); });
}

function preferences() {
  modalStart("设置");
  const startup = el("input"), startupLabel = el("label","variant-check"), startupNote = el("p","small");
  startup.type = "checkbox";
  startup.disabled = true;
  startupLabel.append(startup,document.createTextNode(window.folio.mac ? "登录时启动拾页" : "开机自启动"));
  const startupLocation = window.folio.mac ? "Mac 时拾页会在菜单栏运行。" : "Windows 时拾页会在任务栏通知区域运行。";
  startupNote.textContent = "开启后，登录 " + startupLocation;
  startupNote.setAttribute("role","status");
  body.append(startupLabel,startupNote,el("hr","divider"));
  capturePreferences();
  let startupStatus: StartupStatus;
  void service("startup").then((status: StartupStatus) => {
    if (!startup.isConnected || !modal.open) return;
    startupStatus = status;
    startup.checked = status.enabled;
    startup.disabled = !status.available;
  }).catch(error => {
    if (startup.isConnected && modal.open) displayError(error);
  });
  startup.onchange = async () => {
    startup.disabled = true;
    try {
      startupStatus = await service("startup", startup.checked);
      startupNote.textContent = startupStatus.enabled ? "已开启。下次登录 " + startupLocation : "已关闭登录时启动。";
    } catch (error) {
      if (startup.isConnected && modal.open) displayError(error);
    } finally {
      startup.checked = startupStatus.enabled;
      startup.disabled = !startupStatus.available;
    }
  };
  body.append(el("h3", "", "学习偏好"));
  const select = el("select");
  const automatic = el("option", "", "通用 · 按卡片类型练习");
  automatic.value = "";
  select.append(automatic);
  for (const [key, description] of levels) {
    const option = el("option", "", key + "　" + description);
    option.value = key;
    select.append(option);
  }
  select.value = level;
  const saved = el("p", "small", "A1/A2 可借助自己的记忆图，C1/C2 先用英语释义，再翻面核对。");
  select.onchange = async () => {
    select.disabled = true;
    try {
      await service("level", select.value);
      await refresh();
      saved.textContent = "已保存。下次开始复习时使用这项偏好。";
    } catch (e) { select.value = level; displayError(e); }
    finally { select.disabled = false; }
  };
  const load = el("select");
  for (const n of [...new Set([5,10,15,20,dailyLoad])].sort((a,b)=>a-b)) {
    const option = el("option", "", n + " 条"); option.value = String(n); load.append(option);
  }
  load.value = String(dailyLoad);
  load.onchange = async () => {
    load.disabled = true;
    try { await service("dailyLoad",Number(load.value)); await refresh(); }
    catch (e) { load.value = String(dailyLoad); displayError(e); }
    finally { load.disabled = false; }
  };
  const direction = el("select");
  for (const [key,label] of Object.entries(goals)) {
    const opt = el("option","",label); opt.value = key; direction.append(opt);
  }
  direction.value = focusGoal;
  direction.onchange = async () => {
    direction.disabled = true;
    try { await service("focusGoal",direction.value); await refresh(); }
    catch (e) { direction.value = focusGoal; displayError(e); }
    finally { direction.disabled = false; }
  };
  const target = el("select");
  for (const n of [3,5,7]) {
    const option = el("option","","每周 " + n + " 天"); option.value = String(n); target.append(option);
  }
  target.value = String(weeklyTarget);
  target.onchange = async () => {
    target.disabled = true;
    try { await service("weeklyTarget",Number(target.value)); await refresh(); }
    catch (e) { target.value = String(weeklyTarget); displayError(e); }
    finally { target.disabled = false; }
  };
  const time = el("input"); time.type = "time";
  const configured = reminderPrefs.reminderTime ?? defaultReminder;
  time.value = configured || defaultReminder;
  const enabled = el("input"); enabled.type = "checkbox"; enabled.checked = !!configured;
  time.disabled = !enabled.checked;
  enabled.onchange = () => {time.disabled = !enabled.checked;};
  const toggle = el("label","variant-check");
  toggle.append(enabled,document.createTextNode("有待学内容时提醒我"));
  const reminderInfo = el("p","small","保持拾页运行。到点提醒一次，可以推迟半小时或将今天静音。");
  const saveTime = action("保存提醒",async () => {
    if (enabled.checked && !time.value) throw Error("请选择提醒时间。");
    await service("reminderTime",enabled.checked ? time.value : "");
    await refresh();
    reminderInfo.textContent = enabled.checked ? "已保存，每日 " + time.value + " 提醒。" : "每日提醒已关闭。";
  });
  const format = el("select"), ai = el("input");
  for (const [value,label] of [["choice","四选一"],["flashcard","翻面闪卡"],["fill","填释义"]]) {
    const option = el("option","",label); option.value = value; format.append(option);
  }
  format.value = meaningMode;
  ai.type = "checkbox"; ai.checked = meaningAI;
  const aiLabel = el("label","variant-check");
  aiLabel.append(ai,document.createTextNode("AI 判释义"));
  const speak = el("input"), advance = el("input");
  speak.type = advance.type = "checkbox";
  speak.checked = autoSpeak;
  advance.checked = autoAdvance;
  const speakLabel = el("label","variant-check"), advanceLabel = el("label","variant-check");
  speakLabel.append(speak,document.createTextNode("打开复习卡时自动发音"));
  advanceLabel.append(advance,document.createTextNode("答对后自动进入下一题"));
  async function saveMeaningPreferences() {
    format.disabled = ai.disabled = speak.disabled = advance.disabled = true;
    try { await service("meaningPreferences",{mode:format.value,ai:ai.checked,autoSpeak:speak.checked,autoAdvance:advance.checked}); await refresh(); }
    catch (error) {format.value = meaningMode; ai.checked = meaningAI; speak.checked = autoSpeak; advance.checked = autoAdvance; displayError(error);}
    finally {format.disabled = ai.disabled = speak.disabled = advance.disabled = false;}
  }
  format.onchange = ai.onchange = speak.onchange = advance.onchange = saveMeaningPreferences;
  body.append(inputLabel("学习方向",direction), inputLabel("英语水平", select), saved, inputLabel("每日最多学习",load),
    inputLabel("本周学习目标",target), el("hr","divider"), inputLabel("默认认义题型",format), speakLabel, advanceLabel, aiLabel,
    el("p","small","填义、原句理解和来源读听题先用本地释义核对。开启此项后，本地未匹配的作答会连同表达、原句和参考释义发给已连接的 AI。"),
    el("hr","divider"), toggle,inputLabel("每日提醒时间",time),reminderInfo,saveTime,
    el("hr", "divider"),actions(action("配置 AI 连接", () => settings()),action("配置翻译 API",translationSettings)));
}
function deckView(key: "words" | "patterns") {
  const items = cards.filter(c => !c.pendingMeaning && deck(c) === key);

  const head = el("div", "heading");
  head.append(el("h1", "", key === "words" ? "词汇记忆" : "句式与表达"), el("span", "meta", items.length + " 张卡片"));
  view.append(head);
  if (key === "words") {
    if (cards.some(c=>!c.pendingMeaning && c.url)) view.append(action("来源复盘",chooseSource));
    const scheduled:Card[] = today().queue.filter((c:Card) => deck(c) === "words");
    const retries = (pendingFolioChecks(cards) as Card[]).filter(c => deck(c) === "words");
    if (dailyResume()) view.append(action("继续今日学习", startDaily, "solid"));
    else if (scheduled.length) view.append(action("先练今日词卡 · " + scheduled.length, () => startDaily(true), "solid"));
    if (!today().queue.length && retries.length) view.append(action("当天回练 · " + retries.length,correctionRound));
  }

  if (!items.length) view.append(el("p", "empty", key === "words" ?
    "读新闻遇到生词时，在学习卡里选「词汇」收录。" : "从评论、教程或对白中选一个想用的说法，按「表达」或「句式」收录。"));
  for (const c of [...items].reverse()) {
    const row = el("section", "record");
    row.append(el("p", "label", c.articleTitle || "我的摘录"), el("h2", "", c.text), el("p", "quote", c.context),
      action("记忆工坊", () => memoryTools(c)), action("用它造句", () => memoryTools(c, "sentence")));
    row.append(action("换个语境读一读", () => compareContexts(c)));
    if (key === "words" && [c,...(c.encounters || []).filter(e=>!e.independent)].some(s=>/\s/.test(s.context)))
      row.append(action("从原句收一个搭配",()=>collectPhrase(c)));
    if (c.url) row.append(sourceButton(c.url));
    view.append(row);
  }
}
function collectPhrase(c:Card) {
  let focus:MeaningSource & {title?:string;pageTranslation?:PageTranslation}=focusOf(c);
  modalStart("从原句收一个搭配");
  const source=el("textarea"), phrase=el("input"), meaning=el("textarea");
  const choices = el("section", "lesson-queue");
  choices.hidden = true;
  source.value=focus.context; source.readOnly=true;
  const samples=[{context:c.context,url:c.url,title:c.articleTitle || "",translation:c.translation},
    ...(c.encounters || []).filter(e=>!e.independent)].filter(e=>e.context);
  if (samples.length>1) {
    const from=el("select");
    samples.forEach((s,i)=>{
      const option=el("option","",(s.title || "我的摘录") + " · " + s.context.slice(0,48));
      option.value=String(i); option.selected=s.context===focus.context && s.url===focus.url;from.append(option);
    });
    from.onchange=()=>{const s=samples[Number(from.value)];focus={...s,pageTranslation:undefined};source.value=s.context;phrase.value="";meaning.value="";hideSenseChoices(choices);};
    body.append(inputLabel("选择保存过的用法",from));
  }
  phrase.maxLength=600; meaning.maxLength=12000;
  const pick=action("使用选中的词组",()=>{
    const selection=source.value.slice(source.selectionStart,source.selectionEnd).trim();
    if (!selection) throw Error("请在上面的原句里选中连续的几个词，或直接填写词组。");
    phrase.value=selection;meaning.value="";hideSenseChoices(choices);
  });
  function selected() {
    const value=phrase.value.trim();
    if (!value || !focus.context.includes(value) || !ranges(value,termPattern([c.text])).length ||
        !ranges(focus.context,termPattern([value])).some(h=>h.term===value) ||
        value.split(/\s+/).length<2 || value.split(/\s+/).length>12 || sameEnglish(value,c.text))
      throw Error("请选择包含当前词的连续原文，保留完整单词，共 2 至 12 个词。");
    return value;
  }
  phrase.oninput=()=>{meaning.value="";hideSenseChoices(choices);};
  meaning.oninput=()=>hideSenseChoices(choices);
  let saving = false;
  async function savePhrase(senseId?: string) {
    if (saving) return;
    const text = selected(), translation = meaning.value.trim(), original = focus;
    if (!translation) throw Error("请先填写或核对这个搭配的释义。");
    saving = true;
    try {
      const result = await service("capture", {text, context:focus.context, url:focus.url, title:focus.title || "", translation, kind:"表达", senseId});
      if (result.state === "choose") {
        if (source.isConnected && focus === original && phrase.value.trim() === text && meaning.value.trim() === translation)
          showSenseChoices(choices, result.senses, savePhrase);
        return;
      }
      await refresh();
      if (!modal.open || !source.isConnected) return;
      modal.close();
      go("read");
      notice(captureNotice(result.state));
    } finally { saving = false; }
  }
  if (samples.length<=1) body.append(el("p","label",focus.title || "我的摘录"));
  body.append(inputLabel("在原句里选中包含 “"+c.text+"” 的词组",source),pick,
    inputLabel("要学的搭配",phrase),inputLabel("这个搭配在此处的意思",meaning),
    action("请 AI 结合原句释义",async()=>{
      const text=selected(), old=meaning.value, original=focus;
      const translated=await window.folio.assist({kind:"expression",text,context:focus.context});
      if(modal.open && source.isConnected && focus===original && phrase.value.trim()===text && meaning.value===old) {
        meaning.value=translated;
        hideSenseChoices(choices);
      }
    }),action("收进日课", () => savePhrase(), "solid"), choices);
}
function chooseSource() {
  modalStart("来源复盘");
  const groups = sourceGroups(cards.filter(c => !c.pendingMeaning));
  if (!groups.length) { body.append(el("p","","从网页或视频保存一条有出处、原句和释义的摘录，就能在这里自检。")); return; }
  const select = el("select"), preview = el("p","small"), retry=action("只练上次卡住的用法",()=>{
    const g=choice(); sourceRound({...g,items:g.items.filter(i=>i.needsHelp)});
  });
  groups.forEach((g,i) => { const o=el("option","",g.title); o.value=String(i); select.append(o); });
  const choice = () => groups[Number(select.value)];
  function describe() {
    const group=choice(), count=new Set(group.items.map(i=>i.card.id)).size;
    const listening=group.items.some(i=>i.stamp);
    const difficulties = group.items.filter(i => i.needsHelp).length;
    retry.hidden = difficulties === 0;
    preview.textContent = (difficulties ? "上次有 " + difficulties + " 处需要帮助。" : "") + "本轮最多 " + Math.min(3,count) + " 个词或表达。优先练还没自检过的摘录。" +
      (listening ? "有时间点的片段可以先回听。" : "先读原句，再核对自己当时保存的意思。");
  }
  select.onchange=describe; describe();
  body.append(inputLabel("选一次真实浏览的出处",select),preview,actions(action("重读原句",()=>rereadSource(choice())),action("开始自检",()=>sourceRound(choice()),"solid"),retry));
}

function exposeCard(card:Card, question:string) {
  return service("meaningExposure",{id:card.id,translation:card.translation,at:Date.now(),question});
}
function rereadSource(group:SourceGroup) {
  modalStart(group.title);
  const first = group.items[0];
  for (const item of group.items) {
    const translation = el("details");
    translation.append(el("summary","","查看释义"),el("p","",item.translation));
    translation.ontoggle = () => {if (translation.open) void exposeCard(item.card,"reread").catch(displayError);};
    body.append(el("p","quote",item.context),translation);
  }
  body.append(action("完成这次重读",async () => {
    await service("sourceReading",{id:first.card.id,url:first.url});
    modal.close(); await refresh();
  },"solid"));
}

function sourceRound(group:SourceGroup) {
  const seen = new Set<string>();
  const items = group.items.filter(i=>{ if(seen.has(i.card.id)) return false; seen.add(i.card.id); return true; }).slice(0,3);
  const answers:{item:SourceItem;mode:ReplayMode;solo:boolean}[]=[];
  let current = 0, pendingCount = 0;
  function recap() {
    modalStart("这次浏览，哪里还需要翻译？");
    body.append(el("p","label",group.title),el("p","","本轮独立完成 " + answers.filter(a=>a.solo).length + " / " + answers.length + " 项。"));
    if (pendingCount) body.append(el("p","small",`${pendingCount} 项留待核对。`));
    for (const {item,mode,solo} of answers) {
      const row=el("section","record");
      row.append(el("strong","",item.card.text),el("p","small",modeNames[mode] + (solo ? " · 独立完成" : " · 从明天起按日课名额安排这处用法")));
      if (solo) {
        const live=cards.find(c=>c.id===item.card.id);
        if (live) {
          const toggle=action(live.learning ? "暂停这个词的日课" : "恢复这个词的日课",async()=>{
            await service("update",{id:live.id,action:live.learning ? "archive" : "learn"});
            await refresh(); if (row.isConnected && modal.open) recap();
          },"minor");
          row.append(toggle);
        }
      }
      body.append(row);
    }
    body.append(action("结束复盘",()=>{modal.close();go("read");},"solid"));
  }
  function next() {
    const item=items[current];
    if (!item) {recap();return;}
    modalStart("来源复盘 · " + (current+1) + " / " + items.length);
    const panel=el("div","lesson-body"), buttons=el("div","actions"), status=el("p","small");
    status.setAttribute("role","status");
    body.append(el("p","label",group.title + (item.stamp ? " · " + item.stamp : "")),panel,status,buttons);
    const question = {cardId:item.card.id,key:JSON.stringify(["source-round",item.card.id,item.url,item.context,item.translation,item.last,item.mode])};
    type RoundDraft = LessonDraft & {mode?:ReplayMode};
    const draft:RoundDraft = (restoreLesson(drafts,question) as RoundDraft | undefined) ??
      {answer:"",assisted:false,hintShown:false,phase:"answer",variant:false};
    let mode = draft.mode ?? item.mode, busy=false;
    const input=el("input"); input.spellcheck=false; input.autocomplete="off"; input.maxLength=2000;
    input.value=draft.answer;
    const verifier = answerVerifier(input,status,() => panel.isConnected && modal.open && !busy);
    function remember() {
      draft.answer=input.value; draft.mode=mode;
      drafts.drafts[question.key]={...draft};
      localStorage.setItem(draftsKey,JSON.stringify(drafts));
    }
    function hold() {
      remember();
      pendingCount++; current++; next();
    }
    async function save(solo:boolean) {
      if(busy) return;
      busy=true;
      try {
        await service("replay",{id:item.card.id,context:item.context,url:item.url,meaning:item.translation,previous:item.last,
          mode,result:solo ? "solo" : "help",answer:input.value});
        clearLessonDraft(drafts,question);
        localStorage.setItem(draftsKey,JSON.stringify(drafts));
        await refresh();
        if (!panel.isConnected || !modal.open) return;
        answers.push({item,mode,solo}); current++; next();
      } finally {busy=false;}
    }
    function applySourceFeedback(checked?: PracticeFeedback) {
      if (busy) return;
      verifier.cancel();
      if (!checked) draft.assisted = true;
      setPracticeFeedback(draft,checked);
      remember();
      present();
      if (draft.phase === "revealed") void exposeCard(item.card,"source").catch(displayError);
    }
    function showReference() {
      panel.replaceChildren(markedSentence(item.context,item.card.text),el("p","trans",item.translation));
      if (input.value.trim() && draft.checkedAnswer) panel.append(el("p","small","你的作答　" + input.value.trim()));
      status.textContent="";
      buttons.replaceChildren();
      if (showPracticeResult(draft.checkedAnswer,status,buttons,correct => save(correct && !draft.assisted))) return;
      buttons.append(action("用过提示后再答",() => {
        draft.assisted=true; draft.phase="answer"; delete draft.checkedAnswer; remember(); present(); input.focus();
      },"solid"),action("安排回练",()=>save(false)),action("稍后核对",hold,"minor"));
    }
    function present() {
      panel.replaceChildren(); buttons.replaceChildren();status.textContent="";
      if (draft.phase === "revealed") {showReference();return;}
      if (draft.checkedAnswer?.verdict === "unsure") showPracticeResult(draft.checkedAnswer,status,buttons);
      if (mode === "spell") {
        panel.append(el("p","quote",cloze({text:item.card.text,context:item.context})),
          el("p","trans",cloze({text:item.card.text,context:item.translation}) || item.translation),inputLabel("还原当时的英文",input));
        const submit = action("核对写法",()=>{
          if(!input.value.trim()) {status.textContent="先试着写下原词。";return;}
          if (sameEnglish(input.value,item.card.text)) return save(!draft.assisted);
          draft.assisted=true;
          applySourceFeedback({verdict:"wrong",method:"local"});
        },"solid");
        input.onkeydown = event => { if (event.key === "Enter" && !event.isComposing) submit.click(); };
        buttons.append(submit);
      } else {
        panel.append(mode === "listen" ? el("p","","回到视频时间点，听出 “" + item.card.text + "” 在这句里的意思。") :
          markedSentence(item.context,item.card.text),sourceButton(item.url,undefined,item.videoRange),inputLabel("填写这里的释义",input));
        const source = {context:item.context,url:item.url,translation:item.translation};
        const submit = action("核对释义",() => verifier.check(written => verifyWrittenMeaning(item.card,source,written,{sourceMode:mode}),applySourceFeedback),"solid");
        input.onkeydown = event => { if (event.key === "Enter" && !event.isComposing) submit.click(); };
        buttons.append(submit);
        if (mode === "listen") buttons.append(action("现在改做阅读",()=>{
          verifier.cancel(); input.value=""; mode="read"; draft.assisted=true; delete draft.checkedAnswer; remember(); present();
        }));
      }
      buttons.append(action("查看参考释义",()=>applySourceFeedback()));
      if (draft.checkedAnswer?.verdict === "unsure") buttons.append(action("稍后核对",hold,"minor"));
    }
    input.oninput=() => {
      if (draft.checkedAnswer?.verdict === "unsure") {delete draft.checkedAnswer; status.textContent="";}
      remember();
    };
    present();
  }
  next();
}
async function aiExample(card:Card) {
  modalStart("AI 新句 · 加练");
  const status = el("p","message","正在生成这个义项的新句子…");
  const panel = el("div","lesson-body"), controls = actions();
  status.setAttribute("role","status");
  body.append(panel,status,controls);
  let sample:{id:string;sentence:string;translation:string};
  try {sample = await service("newExample",card.id);}
  catch (error) {
    if (!status.isConnected || !modal.open) return;
    displayError(error);
    controls.append(action("重新生成新句",() => aiExample(card),"solid"),action("回到原句",() => compareContexts(card)));
    return;
  }
  if (!status.isConnected || !modal.open) return;
  status.textContent = "";
  const response = el("textarea"); response.maxLength=2000;
  const verifier = answerVerifier(response,status,() => panel.isConnected && modal.open);
  const next = () => modal.close();
  const issue = () => action("这句是另一个意思 · 回到原句",() => {verifier.cancel(); compareContexts(card);},"minor");
  let referenceShown = false;
  const reference = el("p","trans",sample.translation);
  function showReference() {
    if (referenceShown) return;
    referenceShown = true;
    panel.append(reference);
    void exposeCard(card,"ai-example").catch(displayError);
  }
  function present() {
    controls.replaceChildren();
    const submit = action("核对释义",() => verifier.check(written => service("judgeExample",{id:card.id,exampleId:sample.id,answer:written}), result => {
      if (result.verdict === "unsure") {
        showPracticeResult(result,status,controls);
        return;
      }
      const assisted = referenceShown;
      showReference();
      response.readOnly=true;
      controls.replaceChildren();
      showPracticeResult(result,status,controls,next);
      if (assisted) status.append(" · 作答前已看参考释义");
      controls.append(issue());
    }),"solid");
    response.onkeydown = event => {
      if (event.key === "Enter" && !event.isComposing && !event.shiftKey && !response.readOnly) {event.preventDefault(); submit.click();}
    };
    controls.append(submit,action("查看参考释义",() => {verifier.cancel(); showReference();},"minor"),issue(),action("结束加练",next,"minor"));
  }
  panel.append(markedSentence(sample.sentence,card.text),inputLabel("先试着解释这里的意思",response));
  present(); response.focus();
}
function compareContexts(c: Card) {
  modalStart("换个语境读一读");
  body.append(el("h3", "english-heading", c.text), el("p", "small", "读两处原文，想想这个表达在这里是否还是同一个意思。"));
  body.append(action("换一句 · AI 新句",() => aiExample(c),"minor"));
  const seen = new Set<string>();
  for (const entry of [c, ...(c.encounters || [])]) {
    if (seen.has(entry.context)) continue;
    seen.add(entry.context);
    const section = el("section", "record"), answer = el("details");
    section.append(el("p", "quote", entry.context));
    answer.ontoggle = () => {if (answer.open) void exposeCard(c,"compare").catch(displayError);};
    answer.append(el("summary", "", "核对当时收录的释义"), el("p", "", entry.translation));
    appendPageTranslation(answer, entry.pageTranslation);
    section.append(answer);
    if (entry.url) section.append(sourceButton(entry.url));
    body.append(section);
  }
}
function growth() {
  const head = el("div", "heading");
  head.append(el("h1", "", "成长路线"));
  view.append(head);
  const active = cards.filter(c=>c.learning&&!c.pendingMeaning);
  const list = el("ol","route");
  for (const stage of ["recall","maintain"] as Stage[]) {
    const group = active.filter(c=>stageOf(c)===stage);
    const li = el("li");
    const detail = el("details");
    detail.append(el("summary","",stageNames[stage] + " · " + group.length + " 条"));
    for (const c of group) detail.append(el("p","small", c.text + " · " + lessonReason(c)));
    li.append(detail); list.append(li);
  }
  view.append(list,weeklyPanel());
  const cutoff = new Date(); cutoff.setHours(0,0,0,0); cutoff.setDate(cutoff.getDate()-6);
  const attempts = cards.flatMap(c=>c.replays || []).filter(e=>e.at >= +cutoff && e.at <= Date.now());
  if (attempts.length) {
    const report=el("section","notebook-section");
    report.append(el("h2","section-heading","近七天回到原素材"));
    for (const mode of Object.keys(modeNames) as ReplayMode[]) {
      const rows=attempts.filter(e=>e.mode===mode);
      if(rows.length) report.append(el("p","",modeNames[mode] + " · 独立 " + rows.filter(e=>e.result==="solo").length + " / " + rows.length + " 次"));
    }
    report.append(el("p","small","读、听可填写释义自动核对，拼写按收录的英文核对。"),action("再试一次来源复盘",chooseSource)); view.append(report);
  }
  const start = new Date(); start.setHours(0,0,0,0); start.setDate(start.getDate()-6);
  const now = Date.now();
  const rows = cards.flatMap(card => (card.course?.history ?? []).map(entry => ({card,entry})))
    .filter(({entry}) => entry.at >= +start && entry.at <= now).sort((a,b) => b.entry.at-a.entry.at);
  const practice = el("section","notebook-section");
  practice.append(el("h2","section-heading","最近七天练习"));
  const groups = [
    {label:"选义", selected:rows.filter(({entry}) => entry.meaning?.mode === "choice"), meaning:true},
    {label:"填义", selected:rows.filter(({entry}) => entry.meaning?.mode === "fill"), meaning:true},
    {label:"原句理解", selected:rows.filter(({entry}) => !entry.meaning && ["recall","maintain"].includes(entry.stage)), meaning:false},
    {label:"挖空还原", selected:rows.filter(({entry}) => entry.stage === "rebuild"), meaning:false},
    {label:"自己造句", selected:rows.filter(({entry}) => entry.stage === "apply"), meaning:false},
  ];
  for (const {label,selected,meaning} of groups) {
    const detail = el("details");
    const correct = selected.filter(({entry}) => entry.meaning?.result === "correct" && entry.meaning.invalidatedAt === undefined).length;
    const independent = selected.filter(({entry}) => entry.outcome === "independent" && entry.meaning?.invalidatedAt === undefined).length;
    detail.append(el("summary","",label + (meaning ? "答对 " + correct + "/" + selected.length + " · " : " · ") +
      "独立完成 " + independent + (meaning ? " 次" : "/" + selected.length)));
    if (!selected.length) detail.append(el("p","small","这七天还没有这类作答。"));
    for (const {card,entry} of selected) {
      const status = entry.correction?.result === "corrected" || entry.wordCheck === "spelled" ? " · 已订正" : "";
      const record = el("div","lesson-line");
      record.append(el("p","",card.text + " · " + (entry.meaning?.translation ?? card.translation)),
        el("p","small",localDate(entry.at) + " · " + outcomeNames[entry.outcome] + status));
      if (entry.meaning?.invalidatedAt !== undefined) record.append(el("p","small","原义项已更正 · 只保留当时作答"));
      if (entry.sourceAccess) record.append(el("p","small",entry.sourceAccess === "saved" ? "使用收藏原句完成回想" : "已打开出处入口"));
      if (entry.meaning?.guessed) record.append(el("p","small","这次是猜的"));
      if (entry.meaning?.answeredAt !== undefined && entry.meaning.previousExposureAt !== undefined)
        record.append(el("p","small","与上次查看释义相隔 " + Math.floor((entry.meaning.answeredAt-entry.meaning.previousExposureAt)/3600000) + " 小时"));
      if (entry.meaning) record.append(el("p","small","作答　" + (entry.meaning.answer || "不知道") + " · " +
        {local:"本地判答",ai:"AI 判答",manual:"人工核对"}[entry.meaning.judgedBy]),markedSentence(entry.meaning.context,card.text));
      if (entry.correction?.meaning) record.append(el("p","small","回练　" + (entry.correction.meaning.answer || "不知道") +
        (entry.correction.result === "corrected" ? " · 已订正" : " · 留到下次")));
      detail.append(record);
    }
    practice.append(detail);
  }
  const issues = cards.flatMap(card => (card.meaningIssues ?? []).map(issue => ({card,issue})))
    .filter(({issue}) => issue.at >= +start && issue.at <= now);
  if (issues.length) {
    const detail = el("details");
    detail.append(el("summary","",`因题目问题未作答 · ${issues.length} 条`));
    for (const {card,issue} of issues) detail.append(el("p","small",card.text + " · " +
      (issue.translation ?? card.translation) + " · " + localDate(issue.at) + (issue.resolvedAt === undefined ? " · 待检查" : " · 已恢复")),
      markedSentence(issue.context,card.text));
    practice.append(detail);
  }
  view.append(practice);
  view.append(action("查看今日安排",()=>go("read")));
}
function memoryTools(c: Card, selected: "sentence" | "parts" | "scene" = "sentence") {
  modalStart(c.text, "en");
  const memo = { ...c.memo };
  const tabs = el("div", "controls"), content = el("div");
  const original = c.encounters?.at(-1)?.context || c.context;
  body.append(el("p", "quote", original), tabs, content);
  const nav: HTMLButtonElement[] = [];
  let captureDraft = () => {};
  function editor(mode: typeof selected) {
    captureDraft();
    selected = mode;
    for (const b of nav) b.classList.toggle("active", b.dataset.mode === mode);
    content.replaceChildren();
    const text = el("textarea");
    text.maxLength = 1600;
    text.value = memo[mode] || "";
    let drawing: ReturnType<typeof sketchPad> | undefined;
    if (mode === "sentence") {
      content.append(el("p", "", "想想今天自己经历的一件事，试着用这个词或句式说出来。写完后和原句对照。"));
    } else if (mode === "parts") {
      content.append(el("p", "trans", wordParts(c.text) || "这个表达还没有内置拆解。可以记下核对过的词根、词缀或同族词。"));
    } else {
      drawing = sketchPad(memo.sketch || "");
      content.append(el("p", "", "把当时看到的场景画成一个提示。比如记 bridge，可以画出上班路上经过的那座桥。"),
        drawing.canvas, action("重画", drawing.clear, "minor"));
    }
    const label = mode === "sentence" ? "我的生活例句" : mode === "parts" ? "我的构词笔记" : "我的图像联想";
    content.append(inputLabel(label, text));
    captureDraft = () => {
      memo[mode] = text.value;
      if (drawing) memo.sketch = drawing.value();
    };
    content.append(action("保存记忆笔记", async () => {
      captureDraft();
      const fields = Object.fromEntries(Object.entries(memo).filter(([k,v]) => v !== (c.memo?.[k as keyof typeof memo] || "")));
      if (Object.keys(fields).length) await service("memo", {id:c.id, fields});
      modal.close();
      await refresh();
      notice("笔记已保存。");
    }, "solid"));
  }
  for (const [mode,name] of [["sentence","造句"],["parts","词根词缀"],["scene","图像联想"]] as const) {
    const b = action(name, () => editor(mode), "");
    b.dataset.mode = mode;
    nav.push(b);
    tabs.append(b);
  }
  editor(selected);
}
function pairDialog() {
  modalStart("连接浏览器助手");
  const panel = el("section", "lesson-body");
  pairPanel = panel;
  const copied = el("p", "message");
  copied.setAttribute("role", "status");
  body.append(
    panel,
    el(
      "p",
      "",
      "1. 在 Chrome 或 Edge 的扩展管理页打开开发者模式，加载下方文件夹。",
    ),
    action("打开本版本的扩展文件夹", () => window.folio.browserFolder()),
    el(
      "p",
      "",
      "2. 在拾页扩展里粘贴配对码，再选「译文来源」。使用双语阅读 Next 或流畅阅读时，先在网页显示双语段落，再划选收录。",
    ),
    action(
      "复制本机配对码",
      async () => {
        await service("pair");
        copied.textContent = "已复制，请粘贴到这台电脑的拾页扩展。";
        await refreshLink();
      },
      "solid",
    ),
    action("查看最近验证结果", refreshLink),
    copied,
  );
  showPairStatus(panel);
  return refreshLink();
}
function appendFirstCapture(container: HTMLElement, first: NonNullable<LinkStatus["firstCapture"]>) {
  container.append(el("p", "label", first.pending ? "接收时已暂存，释义可在表达库核对" : "已收录"),
    markedSentence(first.context, first.text));
}
function showPairStatus(panel: HTMLElement) {
  const status = linkStatus;
  panel.replaceChildren();
  if (!status) {
    panel.append(el("p", "small", "正在读取连接状态…"));
    return;
  }
  panel.append(el("p", "", "桌面版 " + status.desktopVersion),
    el("p", "", status.assistantVersion ? "浏览器助手 " + status.assistantVersion :
      status.connected ? "助手未提供版本" : "尚未收到助手版本"),
    el("p", "", status.assistantVerifiedAt ? "最近一次验证 · " +
      new Date(status.assistantVerifiedAt).toLocaleTimeString("zh-CN") : "尚未收到助手请求"));
  if (status.connected) {
    if (!status.compatible) panel.append(el("p", "small", (status.assistantProtocol ?? 0) > status.protocol ?
      "浏览器助手需要新版拾页。请更新桌面端，或重新加载本桌面版附带的助手。" :
      "请重新加载本桌面版附带的浏览器助手。"));
    else panel.append(el("p", "small", "最近一次验证已连接。打开浏览器助手可重新验证。"));
    panel.append(el("p", "", status.fluentReadEnabled === null ? "FluentRead 浮窗收录状态未知" :
      status.fluentReadEnabled ? "FluentRead 浮窗收录 · 上次验证已启用" : "FluentRead 浮窗收录 · 上次验证未启用"));
    if (status.compatible && !status.firstCapture)
      panel.append(el("p", "small", "在正在浏览的英文网页划选一条表达，点击「收录到拾页」，这边会显示收到的原句。"));
  }
  if (status.issues) panel.append(el("p", "message", status.issues));
  if (status.firstCapture) appendFirstCapture(panel, status.firstCapture);
}
function appendPageTranslation(container: HTMLElement, pair?: PageTranslation) {
  if (pair) container.append(el("p", "trans", translationLabel(pair.provider) + " · 段落译文　" + pair.value));
}
type SenseOption = {id: string; translation: string; context: string};
function hideSenseChoices(panel: HTMLElement) {
  panel.hidden = true;
  panel.replaceChildren();
}
function showSenseChoices(panel: HTMLElement, senses: SenseOption[], commit: (senseId: string) => Promise<void>) {
  panel.hidden = false;
  panel.replaceChildren(el("h3", "", "选择义项"), el("p", "small", "同一写法还有以下用法。请选择这条原句所属的义项。"));
  for (const sense of senses) {
    const option = el("section", "lesson-line");
    const description = el("div");
    description.append(el("strong", "", sense.translation), el("p", "small", sense.context));
    option.append(description, action("补到这个义项", () => commit(sense.id)));
    panel.append(option);
  }
  panel.append(actions(action("作为新义项收录", () => commit("new"), "solid"),
    action("返回编辑", () => hideSenseChoices(panel))));
}
function captureNotice(state: unknown) {
  if (state === "duplicate") return "这条原句已经收录。";
  if (state === "pending") return "已暂存原句，可在表达库补释义。";
  if (state === "encounter") return "已把原句添加到该义项。";
  if (state === "created") return "已收录，可在次日的日课中开始复习。";
  throw Error("无法确认收录结果，请在表达库核对后重试。");
}
function meaningEditor(card: Card) {
  const pending = !!card.pendingMeaning;
  modalStart(pending ? "补释义" : "修改释义");
  const meaning = el("textarea"), choices = el("section", "lesson-queue");
  meaning.maxLength = 12000;
  meaning.value = card.translation;
  choices.hidden = true;
  meaning.oninput = () => hideSenseChoices(choices);
  if (!pending) void exposeCard(card,"editor").catch(displayError);
  const original = el("div");
  original.append(markedSentence(card.context, card.text));
  appendPageTranslation(original, card.pageTranslation);
  const retain = el("input"), retainLabel = el("label","variant-check");
  const resetSense = el("input"), resetLabel = el("label","variant-check");
  resetSense.type = "checkbox";
  resetLabel.append(resetSense,document.createTextNode("纠正原先的错误义项，从次日重新首练"));
  resetLabel.hidden = pending;
  retain.type = "checkbox";
  retainLabel.append(retain,document.createTextNode("保留仍适用于新释义的可接受答案"));
  retainLabel.hidden = !card.acceptedMeanings?.some(answer => answer.revokedAt === undefined);
  let saving = false;
  async function submit(senseId?: string) {
    if (saving) return;
    const translation = meaning.value.trim();
    if (!translation) throw Error("请填写这个表达在原句中的释义。");
    saving = true;
    try {
      const result = await service(pending ? "resolveMeaning" : "editMeaning", {id:card.id, translation, senseId, correctSense:resetSense.checked, retainAccepted:retain.checked});
      if (result?.state === "choose") {
        if (meaning.isConnected && translation === meaning.value.trim()) showSenseChoices(choices, result.senses, submit);
        return;
      }
      const active = meaning.isConnected && modal.open;
      if (active && pending) modal.close();
      await refresh();
      if (active && !pending && meaning.isConnected && modal.open) {
        card = result;
        resetSense.checked = false;
        drawAnswers();
        answerStatus.textContent = "已保存释义。";
      } else notice(pending ? captureNotice(result?.state) : "已保存释义。");
    } finally { saving = false; }
  }
  const answerPanel = el("section","lesson-queue"), answerStatus = el("p","small");
  answerStatus.setAttribute("role","status");
  function drawAnswers() {
    retainLabel.hidden = !card.acceptedMeanings?.some(answer => answer.revokedAt === undefined);
    answerPanel.replaceChildren(el("h3","","可接受答案"));
    const input = el("input"); input.maxLength = 2000;
    async function change(text: string, operation: "add" | "revoke" | "restore") {
      card = await service("acceptedMeaning",{id:card.id,text,action:operation});
      await refresh();
      if (!answerPanel.isConnected || !modal.open) return;
      drawAnswers();
      answerStatus.textContent = operation === "add" ? "已保存可接受答案。" : operation === "revoke" ? "已撤销。" : "已恢复。";
    }
    for (const answer of card.acceptedMeanings ?? []) {
      const revoked = answer.revokedAt !== undefined;
      answerPanel.append(actions(el("p","",answer.text),el("span","small",
        (answer.addedBy === "ai" ? "AI 判释义" : "手动添加") + (revoked ? " · 已撤销" : "")),
        action(revoked ? "恢复" : "撤销",() => change(answer.text,revoked ? "restore" : "revoke"),"minor")));
    }
    answerPanel.append(inputLabel("添加这个义项的等价写法",input),action("添加",() => change(input.value,"add"),"minor"));
    const openIssues = (card.meaningIssues ?? []).filter(issue => issue.resolvedAt === undefined);
    if (openIssues.length) answerPanel.append(el("h3","","待检查认义题"));
    for (const issue of openIssues) {
      answerPanel.append(markedSentence(issue.context,card.text));
      if (issue.url) answerPanel.append(sourceButton(issue.url));
      answerPanel.append(action("确认恢复这道题", async () => {
        if (meaning.value.trim() !== card.translation) throw Error("先保存修改后的释义，再恢复题目。");
        card = await service("resolveMeaningIssue",{id:card.id,...issue});
        await refresh();
        if (!answerPanel.isConnected || !modal.open) return;
        drawAnswers();
        answerStatus.textContent = "已按原日期恢复复习。";
      },"minor"));
    }
    answerPanel.append(answerStatus);
  }
  const candidateStatus = el("p","small");
  candidateStatus.setAttribute("role","status");
  function candidateButton(label:string, request:()=>Promise<string>) {
    return action(label, async () => {
      const before = meaning.value;
      const candidate = await request();
      if (meaning.isConnected && modal.open && meaning.value === before) {
        meaning.value = candidate;
        candidateStatus.textContent = "候选释义已填入。对照原句核对后，再确认保存。";
        hideSenseChoices(choices);
      }
    });
  }
  body.append(el("h3", "english-heading", card.text), original, inputLabel("这处用法的释义", meaning), retainLabel,resetLabel,
    actions(candidateButton("AI 补释义", () => window.folio.assist({kind:"expression",text:card.text,context:card.context})),
      candidateButton("翻译 API 补释义", () => service("translateMeaning",card.text)),
      action("确认并保存释义", () => submit(), "solid")), candidateStatus, choices);
  if (!pending) {drawAnswers(); body.append(answerPanel);}
}
function manual() {
  let paired: PageTranslation | undefined;
  let loadedMeaning = "";
  const imported = el("div"), choices = el("section", "lesson-queue");
  choices.hidden = true;

  modalStart("手动摘录");
  const context = el("textarea"),
    term = el("input"),
    meaning = el("textarea"),
    title = el("input"),
    url = el("input"),
    kind = el("select");
  for (const k of ["词汇", "表达", "句式"]) {
    const o = el("option", "", k);
    kind.append(o);
  }
  const clearSuggestedMeaning = () => {
    if (loadedMeaning && meaning.value === loadedMeaning) meaning.value = "";
    hideSenseChoices(choices);
  };
  term.oninput = clearSuggestedMeaning;
  context.oninput = () => { clearSuggestedMeaning(); paired = undefined; imported.replaceChildren(); };
  for (const field of [meaning, title, url, kind]) field.oninput = () => hideSenseChoices(choices);
  const clip = () =>
    validateEncounter({
      ...(paired ? { pageTranslation: paired } : {}),
      text: term.value.trim(),
      context: context.value.trim(),
      url: url.value.trim(),
      title: title.value.trim(),
    });
  let saving = false;
  async function submit(senseId?: string) {
    if (saving) return;
    const c = clip(), translation = meaning.value.trim(), currentKind = kind.value;
    const sourceInput = url.value;
    saving = true;
    try {
      const result = await service("capture", {...c, kind:currentKind, translation, deferMeaning:!translation, senseId});
      if (result.state === "choose") {
        if (term.isConnected && context.value.trim() === c.context && term.value.trim() === c.text &&
            title.value.trim() === c.title && url.value === sourceInput &&
            meaning.value.trim() === translation && kind.value === currentKind)
          showSenseChoices(choices, result.senses, submit);
        return;
      }
      if (term.isConnected) modal.close();
      await refresh();
      notice(captureNotice(result.state));
    } finally { saving = false; }
  }
  async function showCandidate(c: ReturnType<typeof clip>, candidate: Promise<string>) {
    const before = meaning.value;
    const result = await candidate;
    if (term.isConnected && modal.open && context.value.trim() === c.context && term.value.trim() === c.text && meaning.value === before) {
      loadedMeaning = result;
      meaning.value = result;
      hideSenseChoices(choices);
    }
  }
  body.append(
    action("打开学习片段", () =>
      fileInput(".folio", async (file) => {
        const data = JSON.parse(await readFile(file));
        if (data.format !== "folio-encounter-1")
          throw Error("请打开包含选区或字幕的学习片段。");
        const c = validateEncounter(data);
        if (data.meaning !== undefined && (typeof data.meaning !== "string" || data.meaning.length > 12000))
          throw Error("学习片段的释义格式无效。");
        if (!term.isConnected || !modal.open) return;
        paired = c.pageTranslation;
        imported.replaceChildren();
        appendPageTranslation(imported, paired);
        hideSenseChoices(choices);
        loadedMeaning = data.meaning?.trim() || (c.text === c.context && paired ? paired.value : "");
        meaning.value = loadedMeaning;
        context.value = c.context;
        term.value = c.text;
        title.value = c.title;
        url.value = c.url;
        kind.value = ["词汇", "表达", "句式"].includes(data.kind) ? data.kind :
          /[.!?]$/.test(c.text) ? "句式" : c.text.includes(" ") ? "表达" : "词汇";
      }),
    ),
    inputLabel("原句", context),
    imported,
    inputLabel("想学的部分", term),
    actions(
      action("离线查词", async () => {
        const c = clip();
        await showCandidate(c, window.folio.lookup(c.text).then(hit => {
          if (!hit) throw Error("词典未收录，试试 AI 或写下自己的理解。");
          return hit.meaning;
        }));
      }),
      action("AI 补释义", async () => {
        const c = clip();
        await showCandidate(c, window.folio.assist({kind:"expression", text:c.text, context:c.context}));
      }),
      action("翻译 API 补释义", async () => {
        const c = clip();
        await showCandidate(c, service("translateMeaning",c.text));
      }),
    ),
    inputLabel("释义（留空会保存为待补释义）", meaning),
    inputLabel("类型", kind),
    inputLabel("来源标题（可选）", title),
    inputLabel("网页或视频时间点链接（可选）", url),
    action("收进学习库", () => submit(), "solid"),
    choices,
  );
}
type BackupConflict = {key:string; text:string; translation:string; context:string; senses:SenseOption[]};
async function importBackup(backup: unknown, choices?: Record<string,string>, complete?: () => void) {
  const result = await service(choices ? "importResolve" : "import",choices ? {backup,choices} : backup);
  if (result.state !== "choose") {
    complete?.();
    await refresh();
    if (modal.open) modal.close();
    notice(`已新增 ${result.added} 个义项，补充 ${result.sources} 处出处，已处理 ${result.confirmed} 个待确认项。`);
    return;
  }
  modalStart("确认备份中的义项");
  body.append(el("p","small",`还有 ${result.conflicts.length} 个义项需要确认归属。`));
  const inputs = new Map<string,HTMLSelectElement>();
  for (const conflict of result.conflicts as BackupConflict[]) {
    const section = el("section","record");
    section.append(el("h3","",conflict.text + " · " + conflict.translation),el("p","quote",conflict.context));
    const select = el("select");
    const placeholder = el("option","","请选择"); placeholder.value = ""; select.append(placeholder);
    for (const sense of conflict.senses) {
      const option = el("option","","补到已有义项 · " + sense.translation + " · " + sense.context);
      option.value = sense.id; select.append(option);
    }
    for (const [value,label] of [["new","作为新义项导入"],["skip","这项暂不导入"]]) {
      const option = el("option","",label); option.value = value; select.append(option);
    }
    inputs.set(conflict.key,select);
    section.append(inputLabel("这条备份的归属",select)); body.append(section);
  }
  body.append(action("确认并导入", () => {
    const answers = {...choices};
    for (const [key,input] of inputs) {
      if (!input.value) {input.focus(); throw Error("请选择每条记录的归属，或将它暂不导入。");}
      answers[key] = input.value;
    }
    return importBackup(backup,answers,complete);
  },"solid"));
}

function libraryView() {
  const heading = el("div", "heading");
  const transfer = actions(
    action("导入学习库", () =>
      fileInput(".json", async file => {
        await importBackup(JSON.parse(await readFile(file)));
      }), "paper-tag"),
    action("导出学习库", async () => {
      const data = await service("read");
      const href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const a = el("a");
      a.href = href;
      a.download = "拾页学习库.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 30000);
    }, "paper-tag"),
  );
  transfer.classList.add("library-transfer");
  heading.append(el("h1", "", "表达库"), transfer);
  const studyViews = actions(
    action("词汇卡", () => go("words"), "paper-tab"),
    action("句式卡", () => go("patterns"), "paper-tab"),
    action("自由加练", () => go("daily"), "paper-tab"),
  );
  studyViews.classList.add("library-views");
  view.append(heading, studyViews);
  if (legacyRecords.length) view.append(preservedLibrary());
  if (!cards.length) {
    view.append(
      el("div", "empty", "收录网页词句或视频字幕后，原句和释义会出现在这里。"),
    );
    return;
  }
  const term = el("input"), day = el("input"), pending = el("input"), list = el("div");
  term.type = "search";
  term.value = libraryTerm;
  day.type = "date";
  day.value = libraryDate;
  pending.type = "checkbox";
  pending.checked = pendingOnly;
  term.oninput = () => { libraryTerm = term.value; drawLibraryRows(list); };
  day.oninput = () => { libraryDate = day.value; drawLibraryRows(list); };
  pending.onchange = () => { pendingOnly = pending.checked; drawLibraryRows(list); };
  const filter = actions(inputLabel("查找英文、释义或场景", term), inputLabel("收录日期", day));
  const onlyPending = el("label", "variant-check");
  const pendingCount = cards.filter(card => card.pendingMeaning).length;
  onlyPending.append(pending, document.createTextNode("只看待补释义 · " + pendingCount + " 条"));
  const expressionChoices = expressionLegacySelection(cards,expressionHooks());
  view.append(filter, actions(onlyPending, batchFillControls(pendingCount)));
  if (expressionChoices) view.append(expressionChoices);
  view.append(list);
  drawLibraryRows(list);
}

function batchFillControls(count: number) {
  const holder = el("div", "batch-fill"), status = el("p", "small");
  status.setAttribute("role","status");
  const start = action(`一键补齐待补释义 (${count})`, async () => update(await service("captureBatch","start")));
  const cancel = action("取消补齐", async () => update(await service("captureBatch","cancel")), "minor");
  let timer: ReturnType<typeof setTimeout>;
  function update(value: (FillProgress & {running:boolean}) | null) {
    if (!holder.isConnected) return;
    start.hidden = !count || !!value?.running;
    cancel.hidden = !value?.running;
    status.textContent = !value ? "" : value.running
      ? `正在补齐 ${value.processed} / ${value.total}…`
      : `${value.cancelled ? "已取消。":""}已补齐 ${value.filled} 条，剩余 ${value.remaining} 条需手动补充`;
    clearTimeout(timer);
    if (value?.running) timer = setTimeout(poll, 320);
  }
  const poll = () => {
    if (holder.isConnected) void service("captureBatch").then(update).catch(displayError);
  };
  start.hidden = !count;
  cancel.hidden = true;
  holder.append(start, cancel, status);
  void Promise.resolve().then(poll);
  return holder;
}
function preservedLibrary() {
  const archive = el("details", "lesson-queue");
  archive.append(el("summary", "", "保留的旧记录 · " + legacyRecords.length + " 条"));
  const records = legacyRecords;
  archive.ontoggle = () => {
    if (!archive.open || archive.querySelector(".record")) return;
    for (const old of records) {
      const row = el("section", "record");
      row.append(el("h3", "", old.text), el("p", "trans", old.translation), el("p", "quote", old.context));
      appendPageTranslation(row, old.pageTranslation);
      if (old.url) row.append(sourceButton(old.url));
      for (const source of old.encounters ?? []) {
        row.append(el("p", "quote", source.context), el("p", "trans", source.translation));
        appendPageTranslation(row, source.pageTranslation);
        if (source.url) row.append(sourceButton(source.url));
      }
      for (const entry of old.course?.history ?? [])
        row.append(el("p", "small", localDate(entry.at) + " · " + stageNames[entry.stage] + " · " + outcomeNames[entry.outcome]));
      archive.append(row);
    }
  };
  return archive;
}

function moveSourceDialog(card: Card, sample: {context:string;url:string}) {
  const candidates = cards.filter(c => !c.pendingMeaning && c.id !== card.id && identity(c.text) === identity(card.text));
  modalStart("调整出处的义项");
  body.append(markedSentence(sample.context,card.text));
  for (const target of candidates) {
    const row = el("section","record");
    row.append(el("h3","",target.translation),el("p","quote",target.context),action("归入这个义项",async () => {
      await service("moveSource",{id:card.id,targetId:target.id,context:sample.context,url:sample.url});
      if (row.isConnected) modal.close();
      await refresh(); notice("已调整这处原句的义项。");
    }));
    body.append(row);
  }
}
function drawLibraryRows(list: HTMLElement) {
  list.replaceChildren();
  const term = libraryTerm.trim().normalize("NFKC").toLowerCase();
  const matches = cards.filter(c =>
    (!pendingOnly || c.pendingMeaning) &&
    expressionSearch(c,term) &&
    (!libraryDate || localDate(c.created) === libraryDate ||
      c.encounters?.some(e => e.at !== undefined && localDate(e.at) === libraryDate)));
  if (!matches.length) list.append(el("p", "empty", "未找到符合条件的表达。"));
  for (const c of [...matches].reverse()) {
    const outer = el("div", "record");
    const chineseSearch = /\p{Script=Han}/u.test(term) && !c.pendingMeaning;
    const row = chineseSearch ? el("details") : outer;
    if (chineseSearch) {
      outer.append(el("h2","translation-heading",c.translation));
      if (c.articleTitle) outer.append(el("p","small",c.articleTitle));
      if (c.url) outer.append(sourceButton(c.url));
      row.append(el("summary","","回想后查看英文与原句"));
      outer.append(row);
    }
    const canMove = !c.pendingMeaning && cards.some(other => other.id !== c.id && !other.pendingMeaning &&
      identity(other.text) === identity(c.text));
    row.append(
      el("div", "label", [c.kind, c.articleTitle, localDate(c.created)].filter(Boolean).join(" · ")),
      el("h2", "", c.text),
      (() => {
        if (c.pendingMeaning || chineseSearch) return el("p","",c.pendingMeaning ? "待补释义" : c.translation);
        const gloss = el("details");
        gloss.append(el("summary","","查看释义"),el("p","",c.translation));
        gloss.ontoggle = () => {if (gloss.open) void exposeCard(c,"library").catch(displayError);};
        return gloss;
      })(),
      el("p", "quote", c.context),
    );
    const refinement = captureNotes[c.id];
    if (refinement?.before && refinement.after === c.translation) {
      const details = el("details", "capture-dictionary");
      details.append(el("summary","","查看收录时的词典释义"),el("p","",refinement.before),
        action("恢复词典释义", async () => { await service("undoCaptureRefinement",c.id); await refresh(); }, "minor"));
      row.append(details);
    }
    if (c.memo?.reply) row.append(el("p","trans","我的回应　" + c.memo.reply));
    const issues = c.meaningIssues?.filter(issue => issue.resolvedAt === undefined).length;
    if (issues) row.append(el("p","small","待检查认义题 · " + issues));
    if (c.learning && !c.pendingMeaning) row.append(el("p","small","下一步 · " + stageNames[stageOf(c) as Stage]));
    appendPageTranslation(row, c.pageTranslation);
    if (c.url) row.append(sourceButton(c.url));
    if (canMove && c.context) row.append(action("调整这处原句的义项",() => moveSourceDialog(c,c),"minor"));
    if (c.encounters?.length) {
      const list = el("details");
      list.ontoggle = () => {if (list.open) void exposeCard(c,"encounter-list").catch(displayError);};
      list.append(el("summary", "", "其他语境 · " + c.encounters.length));
      for (const e of c.encounters) {
        list.append(
          el("p", "quote", e.context),
          el(
            "p",
            "small",
            e.translation + (e.independent ? " · 本次自评独立读懂" : ""),
          ),
        );
        appendPageTranslation(list, e.pageTranslation);
        if (e.url) list.append(sourceButton(e.url));
        if (canMove) list.append(action("调整这处原句的义项",() => moveSourceDialog(c,e),"minor"));
      }
      row.append(list);
    }
    if (c.reencounters?.length) {
      const detail = el("details");
      detail.append(el("summary","","已记录的重遇 · " + c.reencounters.length));
      for (const e of [...c.reencounters].reverse()) {
        const credited = !!e.credit && e.credit.revokedAt === undefined;
        detail.append(el("p","small",localDate(e.at) + " · " + (e.invalidatedAt !== undefined ? "义项归属待核实" : e.assessment === "independent" ? "看译文前读懂" : "借助译文才懂")),
          el("p","quote",e.context));
        if (credited) detail.append(el("p","small","抵扣的题目　" + e.credit!.question.context));
        const amend = async (assessment?:string) => {
          await service("encounterAmend",{senseId:c.id,id:e.id,assessment}); await refresh();
        };
        if (credited) detail.append(action("撤销抵扣",() => amend(),"minor"));
        if (e.assessment === "independent") detail.append(action("改为借助译文才懂",() => amend("with-translation"),"minor"));
      }
      row.append(detail);
    }
    if (c.pastSources?.length) {
      const archive = el("details");
      archive.append(el("summary","","已转移的历史出处 · " + c.pastSources.length));
      for (const past of c.pastSources) {
        archive.append(el("p","quote",past.context),el("p","small",past.translation));
        if (past.url) archive.append(sourceButton(past.url));
      }
      row.append(archive);
    }
    row.append(action(c.pendingMeaning ? "补释义" : "修改释义", () => meaningEditor(c), c.pendingMeaning ? "solid" : "minor"));
    if (c.waitingForSource) row.append(el("p","small","已暂停 · 补上新出处后可继续复习。"));
    else if (!c.pendingMeaning) row.append(
      el(
        "p",
        "small",
        c.learning
          ? "下次复习 " + new Date(c.due).toLocaleDateString()
          : "已暂停复习",
      ),
      action(
        c.learning ? "暂停复习" : "恢复复习",
        async () => {
          await service("update", {
            id: c.id,
            action: c.learning ? "archive" : "learn",
          });
          await refresh();
        },
        "minor",
      ),
    );
    if (!c.pendingMeaning) row.append(expressionGoal(c,expressionHooks()));
    list.append(outer);
  }
}
async function switchWindow(small: boolean, next?: Page) {
  await service("windowMode", small ? "compact" : "expanded");
  document.body.classList.remove("corner-lesson");
  document.body.classList.toggle("compact", small);
  setMaximizeLabel(false);
  if (next) go(next);
}

let quickOpening = false;
async function launchQuickCapture() {
  const dialog = byId<HTMLDialogElement>("quick-capture");
  if (!dialog || dialog.open || modal.open || quickOpening) return;
  quickOpening = true;
  const compact = document.body.classList.contains("compact");
  try {
    const clip = await service("captureClipboard");
    if (modal.open) return;
    if (compact) {
      await service("windowMode","lesson");
      document.body.classList.add("corner-lesson");
    }
    renderQuickCapture(dialog,clip);
    dialog.addEventListener("close", () => {
      if (compact) void switchWindow(true).catch(displayError);
    }, {once:true});
  } finally {
    quickOpening = false;
  }
}

function renderQuickCapture(dialog: HTMLDialogElement, clip: {kind:string; term:string; context:string} | null) {
  const content = byId("quick-capture-body");
  const term = el("input"), source = el("textarea"), meaning = el("textarea");
  const line = el("div","quick-quote"), words = el("div","quick-chips"), preview = el("div","quick-preview");
  const status = el("p","small"), resultArea = el("div","quick-result");
  const edit = el("details","quick-edit"), editLabel = el("summary","","改释义");
  status.setAttribute("role","status");
  term.value = clip?.term ?? "";
  term.maxLength = 600;
  source.value = clip?.kind === "sentence" ? clip.context : "";
  source.maxLength = 2000;
  source.rows = 2;
  meaning.maxLength = 12000;
  meaning.rows = 2;
  term.spellcheck = source.spellcheck = false;
  const editSource = el("details","quick-edit-source");
  editSource.append(el("summary","","填写或修改原句"),inputLabel("原句（单词可以直接收录）",source));
  edit.append(editLabel,inputLabel("我的释义",meaning));
  let revision = 0, automatic = false, chosen = false, busy = false, saved = false;

  const save = action("收录到拾页", () => submit(), "solid");
  const submit = async (senseId?: string) => {
    if (busy || saved) return;
    const text = term.value.trim(), context = source.value.trim() || text;
    if (!text || !context.includes(text)) {
      status.textContent = !text ? "请填写英文词句或从原句中选择。": "请选择原句里出现的词或表达。";
      term.focus();
      return;
    }
    busy = save.disabled = true;
    const active = revision;
    const translation = meaning.value.trim();
    const payload = {text, context, translation, type:"manual", title:"剪贴板", url:"", senseId,
      deferMeaning:!translation && (!senseId || senseId === "new"), smartMerge:true,
      lookupMissing:!translation && !chosen, automaticMeaning:automatic, refineAfterCapture:!chosen,
      meaningShown:!!translation};
    try {
      const result = await service("capture",payload);
      if (!dialog.open || active !== revision) return;
      resultArea.replaceChildren();
      if (result.state === "choose") {
        status.textContent = "这次原句属于哪个义项？";
        for (const sense of result.senses) {
          resultArea.append(el("p","small",sense.translation + " · " + sense.context),
            action("补到这个义项",() => submit(sense.id),"paper-tag"));
        }
        resultArea.append(action("作为新义项收录",() => submit("new"),"paper-tag"));
        return;
      }
      saved = true;
      save.hidden = true;
      status.textContent = result.autoMerged ? `已并入已有义项（${result.mergedTranslation}）`
        : result.state === "pending" ? "已收录原句 · 待补释义"
        : result.state === "duplicate" ? "这条原句已在表达库。" : "已收录到表达库。";
      if (result.autoMerged) {
        resultArea.append(action("拆成新义项",async () => {
          try {
            await service("captureSplit",{id:result.id,context,url:"",attachedAt:result.attachedAt,
              translation:chosen && translation !== result.mergedTranslation ? translation : ""});
            status.textContent = "已拆出新义项，可在表达库核对释义。";
            resultArea.replaceChildren();
          } catch (error) { status.textContent = ipcErrorMessage(error); }
        },"minor"));
      }
    } catch (error) {
      status.textContent = ipcErrorMessage(error);
    } finally {
      busy = false;
      save.disabled = saved;
    }
  };

  const updateSentence = () => {
    const original = source.value.trim();
    line.replaceChildren();
    words.replaceChildren();
    if (!original) return;
    line.append(markedSentence(original,term.value.trim()));
    const tokens = [...new Set(original.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) || [])];
    for (const word of tokens.slice(0,18)) words.append(action(word,() => selectTerm(word),"paper-tag"));
  };
  const lookup = async () => {
    const active = ++revision, word = term.value.trim();
    preview.replaceChildren();
    updateSentence();
    if (!word) return;
    const speech = el("div","quick-speech");
    pronunciation(speech,word);
    preview.append(speech,el("p","small","查询离线词义…"));
    const hit = await window.folio.lookup(word).catch(() => null);
    if (active !== revision || chosen || saved || !dialog.open) return;
    preview.replaceChildren(speech);
    if (!hit) {
      preview.append(el("p","small","离线词典未找到，可直接收录或填写释义。"));
      return;
    }
    meaning.value = hit.meaning;
    automatic = true;
    const summary = el("p","quick-meaning",hit.meaning);
    preview.prepend(summary);
    if ((hit.senses?.length ?? 0) > 1) {
      const chips = el("div","quick-chips");
      for (const sense of hit.senses ?? []) {
        const chip = action(sense,() => {
          meaning.value = summary.textContent = sense;
          automatic = false;
          chosen = true;
          for (const item of chips.children) item.setAttribute("aria-pressed",String(item === chip));
        },"paper-tag");
        chip.setAttribute("aria-pressed","false");
        chips.append(chip);
      }
      preview.append(chips);
    }
    if (hit.fullMeaning) {
      const full = el("details","capture-dictionary");
      full.append(el("summary","","完整词典"),el("p","",hit.fullMeaning));
      preview.append(full);
    }
  };
  let timer: ReturnType<typeof setTimeout>;
  const resetMeaning = () => {
    revision++;
    clearTimeout(timer);
    chosen = automatic = saved = false;
    save.hidden = false;
    meaning.value = "";
    resultArea.replaceChildren();
  };
  const selectTerm = (text: string) => {
    term.value = text;
    resetMeaning();
    void lookup();
  };
  line.onpointerup = () => {
    const selection = window.getSelection(), text = selection?.toString().trim() || "";
    if (selection?.anchorNode && selection.focusNode && line.contains(selection.anchorNode) && line.contains(selection.focusNode) &&
        /^[A-Za-z][A-Za-z'’ -]{0,599}$/.test(text) && source.value.includes(text)) selectTerm(text);
  };
  term.oninput = () => {
    resetMeaning();
    preview.replaceChildren();
    timer = setTimeout(() => { if (dialog.open) void lookup(); }, 160);
  };
  source.oninput = updateSentence;
  meaning.oninput = () => {
    revision++;
    clearTimeout(timer);
    chosen = true;
    automatic = false;
  };
  const example = action("AI 补一句例句", async () => {
    const word = term.value.trim();
    if (!word || source.value.trim()) return;
    const active = revision;
    status.textContent = "正在生成例句…";
    try {
      const sentence = (await window.folio.assist({kind:"captureExample",text:word,context:word})).trim();
      if (active !== revision || !dialog.open || busy || saved || source.value.trim()) return;
      if (sentence.length > 2000 || !sentence.includes(word) || !/[.!?]["'”’]?$/.test(sentence))
        throw Error("例句没有保留原词，仍可直接收录这个词。");
      source.value = sentence;
      updateSentence();
      status.textContent = "已加入 AI 例句。";
    } catch (error) { status.textContent = ipcErrorMessage(error); }
  },"minor");
  example.hidden = true;
  if (clip?.kind !== "sentence") void window.folio.status().then(active => { example.hidden = !active; }).catch(() => {});
  content.replaceChildren(el("p","small",clip?.kind === "sentence" ? "点选词，或在原句中拖选短语。" :
    clip ? "单词或短语可以直接收录。" : "输入英文词句，或粘贴原句后选词。"),line,words,
    inputLabel("要收录的英文",term),editSource,preview,actions(save,example),edit,status,resultArea);
  dialog.onkeydown = event => {
    if (event.isComposing || event.key !== "Enter" || event.altKey || event.shiftKey) return;
    if (!(event.metaKey || event.ctrlKey) && (event.target as HTMLElement).closest("summary,button,textarea")) return;
    event.preventDefault();
    void submit();
  };
  dialog.addEventListener("close",() => { revision++; clearTimeout(timer); },{once:true});
  dialog.showModal();
  term.focus();
  void lookup();
}
async function launchDaily(includeCorrection = false) {
  if (byId<HTMLDialogElement>("quick-capture")?.open) return;
  if (modal.open && body.dataset.study) return;
  await refresh();
  if (!today().queue.length && !(includeCorrection && pendingFolioChecks(cards).length) &&
      !(reviewCards && restoreDailyReview(localDate()))) return;
  if (document.body.classList.contains("compact")) {
    await service("windowMode","lesson");
    document.body.classList.add("corner-lesson");
  }
  startDaily();
  if (!modal.open && document.body.classList.contains("corner-lesson")) await switchWindow(true);
}
function setMaximizeLabel(maximized: boolean) {
  const button = document.querySelector<HTMLButtonElement>('[data-window-action="toggleMaximize"]');
  if (!button) return;
  const label = maximized ? "还原窗口" : "最大化";
  button.setAttribute("aria-label", label);
  button.title = label;
  document.body.classList.toggle("is-maximized", maximized);
}

async function runWindowAction(command: string) {
  const maximized = await service("windowAction", command);
  if (command === "toggleMaximize") setMaximizeLabel(maximized === true);
}

function bindWindowBar() {
  const bar = byId("window-bar");
  const title = byId("section-title");
  const controls = bar.querySelector(".window-controls");
  if (controls) {
    if (window.folio.mac) {
      const close = controls.querySelector(".dismiss");
      if (close) controls.prepend(close);
    } else bar.append(controls);
  }
  let drag: { pointer: number; x: number; y: number; left: number; top: number } | null = null;
  let dragged = false;
  // Native drag regions do not dispatch double-click events. The title area
  // handles both gestures, with the surrounding strip still using native drag.
  title.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    dragged = false;
    if (document.body.classList.contains("is-maximized")) return;
    drag = { pointer: event.pointerId, x: event.screenX, y: event.screenY,
      left: window.screenX, top: window.screenY };
    title.setPointerCapture(event.pointerId);
  });
  title.addEventListener("pointermove", event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const dx = event.screenX - drag.x, dy = event.screenY - drag.y;
    if (!dragged && Math.hypot(dx, dy) < 4) return;
    dragged = true;
    void service("moveExpandedWindow", {
      x: Math.round(drag.left + dx), y: Math.round(drag.top + dy),
    }).catch(displayError);
  });
  title.addEventListener("lostpointercapture", () => { drag = null; });
  bar.addEventListener("dblclick", event => {
    if (!dragged && !(event.target as HTMLElement).closest("button"))
      runWindowAction("toggleMaximize").catch(displayError);
  });
}

async function init() {
  document.body.classList.add(window.folio.mac ? "platform-mac" : "platform-win");
  window.speechSynthesis?.getVoices();
  try {
    const saved = JSON.parse(localStorage.getItem(draftsKey) || "null");
    if (saved) {
      if (!saved.drafts || typeof saved.drafts !== "object" || Array.isArray(saved.drafts))
        throw Error("草稿格式无效。");
      drafts = saved;
    }
    const exposure = JSON.parse(localStorage.getItem("folio.assistedAttempts") || "null");
    if (Array.isArray(exposure?.keys)) legacyExposure = exposure;
  } catch (error) {
    notice("上次的答题草稿读取失败。 " + (error instanceof Error ? error.message : String(error)));
  }
  byId("mini-expand").onclick = () => switchWindow(false, "read").catch(displayError);
  byId("mini-review").onclick = () => launchDaily(true).catch(displayError);
  const warm = byId("mini-warmup");
  if (warm) warm.onclick = () => launchWarmup().catch(displayError);
  const quickButton = byId("mini-quick-capture");
  if (quickButton) quickButton.onclick = () => launchQuickCapture().catch(displayError);
  modal.addEventListener("close",() => {
    stopReviewControls?.();
    stopReviewControls = undefined;
    reviewSession = undefined;
    reviewUndo = undefined;
    if (document.body.classList.contains("corner-lesson") && !modal.open)
      switchWindow(true).catch(displayError);
  });
  for (const [id,cmd] of [["mini-snooze","snooze"],["mini-mute","mute"]]) {
    byId(id).onclick = async () => {
      try { await service("reminder",cmd); await refresh(); } catch (e) { displayError(e); }
    };
  }
  byId("mini-return").onclick = () => switchWindow(true).catch(displayError);
  for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-window-action]")) {
    button.addEventListener("click", () => runWindowAction(button.dataset.windowAction!).catch(displayError));
  }
  bindWindowBar();
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-page]"))
    b.onclick = () => go(b.dataset.page as Page);
  byId("import").onclick = manual;
  byId("pair").onclick = pairDialog;
  byId("settings").onclick = preferences;
  window.folio.changes(() => Promise.all([refresh(), refreshLink()]).catch(displayError));
  window.folio.startDaily(() => launchDaily().catch(displayError));
  window.folio.quickCapture?.(() => launchQuickCapture().catch(displayError));
  const c = await window.folio.status();
  if (c) connectionLabel = c.provider + " · " + c.model;
  await refresh();
  await refreshLink();
  // Keep the legacy desktop snapshot until its import is confirmed.
  const legacy = localStorage.getItem("englishLearningV1");
  if (legacy && !localStorage.getItem("folio.learningMigrated"))
    await importBackup(JSON.parse(legacy),undefined,() => localStorage.setItem("folio.learningMigrated","1"));
  const warning = await service("linkError");
  if (warning) notice(warning);
}
void init().catch(displayError);
