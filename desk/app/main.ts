import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeImage, Notification, powerMonitor, screen, shell, Tray } from "electron";
import type { IpcMainInvokeEvent, Point, Rectangle } from "electron";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assist, translateMeaning, validateConnection, validateTranslationKey } from "./assistant.ts";
import { dictionaryMeanings, lookup } from "./dictionary.ts";
import { buildMeaningChoices } from "./distractors.ts";
import type { Connection, Query, StartupStatus } from "./api.ts";
import type { Card } from "./model.ts";
import { mkdir } from "node:fs/promises";
import { Companion } from "./companion.ts";
import { desktopStore } from "./desktop-store.ts";
import { dailyCoach } from "./daily-coach.ts";
import { sourceLink, validateEncounter } from "../../src/learning/encounter.js";
import { focusOf, planFolioDay, stageOf } from "../../src/learning/course.js";
import { identity } from "../../src/learning/store.js";
import { mutateExpression } from "../../src/learning/expression.js";
import { judgeExpression } from "./expression-judge.ts";
import { amendEncounter, applyEncounterCredit, rememberEncounter } from "../../src/learning/reencounter.js";
import { localUsage, priorMeaning } from "./meaning.ts";
import { publishMacCompanion } from "./mac-companion.ts";
import { anchorNearPoint, clampBoundsToWorkArea, loadWindowState, saveWindowState } from "./window-state.ts";
import { captureSettings } from "./capture-settings.ts";
import { captureShortcut, classifyCaptureText } from "./quick-capture.ts";
import { cleanDictionaryMeaning } from "./meaning-clean.ts";
import { fillPendingMeanings, type FillProgress } from "./capture-meanings.ts";

const mac = process.platform === "darwin";
const profileName = "Folio Reading Desk";
app.setName(mac ? "拾页" : profileName);
const profileOverride = process.env.FOLIO_TEST_USER_DATA_DIR?.trim();
if (profileOverride || mac) {
  const folder = profileOverride ? resolve(profileOverride) : join(app.getPath("appData"), profileName);
  mkdirSync(folder, { recursive: true });
  app.setPath("userData", folder);
}
const loginArgument = "--folio-login";
const loginItemName = "FolioReadingDesk";
const startupAvailable = app.isPackaged && (mac || process.platform === "win32") && !profileOverride;
let startInTray = startupAvailable && !mac && process.argv.includes(loginArgument);

function startupStatus(): StartupStatus {
  if (!startupAvailable) return {available:false,enabled:false};
  if (mac) return {available:true,enabled:app.getLoginItemSettings().openAtLogin};
  const {launchItems} = app.getLoginItemSettings({path:process.execPath,args:[loginArgument]});
  const enabled = launchItems.some(item => item.scope === "user" && item.name === loginItemName && item.enabled &&
    item.path.toLowerCase() === process.execPath.toLowerCase() && item.args.length === 1 && item.args[0] === loginArgument);
  return {available:true,enabled};
}

function setStartup(value: unknown): StartupStatus {
  if (value === undefined) return startupStatus();
  if (typeof value !== "boolean") throw Error("开机自启动设置无效。");
  if (!startupAvailable) throw Error("请在已安装的拾页中设置登录时启动。");
  if (mac) app.setLoginItemSettings({openAtLogin:value});
  else app.setLoginItemSettings({name:loginItemName,path:process.execPath,args:[loginArgument],openAtLogin:value});
  const status = startupStatus();
  if (status.enabled !== value) throw Error(mac ? "请在系统设置的「登录项与扩展」中核对拾页的启动权限。" : "Windows 未应用开机自启动设置，请在 Windows 的「启动应用」中核对。");
  return status;
}
const page = join(__dirname, "index.html");
let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let connection: Connection | null = null;
let translationKey: string | null = null;
let pending = false;
let studyNotification: Notification | null = null;
let library: ReturnType<typeof desktopStore>, companion: Companion;
let coach: ReturnType<typeof dailyCoach>;
let linkError = "";
const browserProtocol = 3;
let assistant: { version: string | null; protocol: number | null; fluentReadEnabled: boolean | null } | undefined;
let assistantVerifiedAt: number | undefined;
let firstCapture: { text: string; context: string; pending: boolean } | undefined;
let capturePrefs: ReturnType<typeof captureSettings>;
let registeredShortcut = "";
let shortcutWarning = "";
let refinements = Promise.resolve();
let batch: {controller: AbortController; progress: FillProgress; running: boolean} | undefined;
type MergeReceipt = {state:string; id:string; autoMerged:true; mergedTranslation:string; attachedAt:number | null};
const mergeReceipts = new Map<string,{source:string; receipt:MergeReceipt}>();
function notify() {
  win?.webContents.send("folio:changed");
}

function openQuickCapture() {
  revealWindow();
  win?.webContents.send("folio:quick-capture");
}

function registerCaptureShortcut(shortcut: string) {
  if (profileOverride || shortcut === registeredShortcut) return true;
  try {
    if (shortcut && !globalShortcut.register(shortcut, openQuickCapture)) return false;
  } catch {
    return false;
  }
  if (registeredShortcut) globalShortcut.unregister(registeredShortcut);
  registeredShortcut = shortcut;
  return true;
}

function captureOptions(data?: {shortcut?: unknown; enabled?: unknown; refine?: unknown}) {
  let {shortcut, enabled, refine, notes} = capturePrefs.read();
  if (data !== undefined) {
    if (typeof data.enabled !== "boolean" || typeof data.refine !== "boolean") throw Error("速记设置无效。");
    const next = captureShortcut(data.shortcut);
    if (!registerCaptureShortcut(data.enabled ? next : "")) {
      return {shortcut, enabled, refine, warning:"这个快捷键已被系统或其他应用占用，原设置仍然有效。"};
    }
    try {
      capturePrefs.write({shortcut:next, enabled:data.enabled, refine:data.refine, notes});
    } catch (error) {
      registerCaptureShortcut(enabled ? shortcut : "");
      throw error;
    }
    ({shortcut, enabled, refine} = capturePrefs.read());
    shortcutWarning = "";
  }
  return {shortcut, enabled, refine, warning:shortcutWarning};
}

async function offlineMeaning(text: string) {
  const hit = await lookup(text, __dirname);
  return hit ? {...hit, from:"离线词典 · " + hit.base} : null;
}

async function contextualMeaning(row: Card, ai: Connection, signal?: AbortSignal) {
  const meaning = await assist({kind:"captureMeaning", text:row.text, context:row.context}, ai, undefined, signal);
  return /[\p{Script=Han}]/u.test(meaning) ? cleanDictionaryMeaning(meaning).summary : "";
}

async function refineCapture(id: string, before: string) {
  const ai = connection;
  if (!capturePrefs.read().refine || !ai) return;
  const row: Card | undefined = (await library.read()).records.find((item: Card) => item.id === id);
  if (!row || row.translation !== before) return;
  const after = await contextualMeaning(row, ai);
  if (!after || after === before || !capturePrefs.read().refine || ai !== connection) return;
  const expected = JSON.stringify(row);
  if (row.pendingMeaning) {
    const result = await library.resolveMeaning({id, translation:after, smartMerge:true, expected});
    if (result.state !== "choose" && result.state !== "refresh-question") notify();
    return;
  }
  const settings = capturePrefs.read();
  capturePrefs.write({...settings, notes:{...settings.notes, [id]:{before,after}}});
  const result = await library.editMeaning({id, translation:after, expected});
  if (!("state" in result)) notify();
}

async function undoRefinement(id: string) {
  const note = capturePrefs.read().notes[id];
  const row: Card | undefined = (await library.read()).records.find((item: Card) => item.id === id);
  if (!note || !row || !note.before || row.translation !== note.after) throw Error("这条释义已修改，请在表达库编辑。");
  const result = await library.editMeaning({id, translation:note.before, expected:JSON.stringify(row)});
  if ("state" in result) throw Error("释义已变更，请重新打开。");
  notify();
}

async function pendingBatch(command: unknown) {
  if (command === "cancel") batch?.controller.abort();
  if (command === "start" && !batch?.running) {
    const items: Card[] = (await library.read()).records.filter((row: Card) => row.pendingMeaning);
    if (batch?.running) return {...batch.progress,running:true};
    const controller = new AbortController();
    const session: NonNullable<typeof batch> = {controller,running:true,progress:{
      total:items.length,processed:0,filled:0,remaining:items.length,cancelled:false,
    }};
    batch = session;
    const key = translationKey, ai = connection;
    void fillPendingMeanings(items, {
      offline: async row => (await offlineMeaning(row.text))?.meaning ?? "",
      translate: key ? async row => key === translationKey ? translateMeaning(row.text,key,undefined,controller.signal) : "" : undefined,
      contextual: ai ? async row => ai === connection ? contextualMeaning(row,ai,controller.signal) : "" : undefined,
      save: async (row, translation) => {
        const result = await library.resolveMeaning({id:row.id,translation,smartMerge:true,expected:JSON.stringify(row)});
        return ["created","duplicate","encounter"].includes(result.state);
      },
    }, controller.signal, progress => { session.progress = progress; }).then(progress => {
      session.progress = progress;
      session.running = false;
      notify();
    });
  }
  return batch ? {...batch.progress,running:batch.running} : null;
}

async function capture(input: any) {
  const clip = validateEncounter(input);
  let translation = input.translation;
  let broad = false;
  if (input.lookupMissing === true || input.automaticMeaning === true) {
    const hit = await offlineMeaning(clip.text).catch(() => null);
    if (input.lookupMissing === true && !translation) translation = localUsage(clip.text,clip.context)?.meaning || hit?.meaning || "";
    broad = !!hit && hit.meaning === translation && hit.senses.length > 1;
  }
  const result = await library.capture({...input, ...clip, translation, base:input.base ?? await captureBase(clip.text),
    smartMerge:input.smartMerge === true && !broad,
    deferMeaning:input.lookupMissing === true && translation ? false : input.deferMeaning});
  if (typeof input.requestId === "string" && /^[a-z0-9-]{1,70}$/i.test(input.requestId) && input.senseId === undefined) {
    const source = JSON.stringify([clip.text, clip.context, clip.url]);
    const previous = mergeReceipts.get(input.requestId);
    if (result.state === "duplicate" && previous?.source === source && previous.receipt.id === result.id) return previous.receipt;
    if ("autoMerged" in result && result.autoMerged) {
      mergeReceipts.set(input.requestId,{source,receipt:{state:result.state,id:result.id,
        autoMerged:true,mergedTranslation:result.mergedTranslation,attachedAt:result.attachedAt}});
      if (mergeReceipts.size > 128) mergeReceipts.delete(mergeReceipts.keys().next().value!);
    }
  }
  if (input.refineAfterCapture === true && capturePrefs.read().refine && connection &&
      (result.state === "pending" || (result.state === "created" && broad))) {
    refinements = refinements.then(() => refineCapture(result.id, translation || "")).catch(() => {});
  }
  if (result.state !== "choose") notify();
  return result;
}
async function splitCapture(input: any) {
  const result = await library.moveSource({id:input.id,context:input.context,url:input.url,
    expectedAt:input.attachedAt,saveForLater:input.saveForLater === true,
    newTranslation:typeof input.translation === "string" ? input.translation : ""});
  mergeReceipts.delete(input.requestId);
  notify();
  return result;
}
async function exclusiveAI<T>(request:()=>Promise<T>) {
  if (pending) throw Error("上一次请求仍在进行，请稍候。");
  const used = connection;
  pending = true;
  try {
    const value = await request();
    if (connection !== used) throw Error("服务连接已变更，请重新查询。");
    return value;
  } finally {
    pending = false;
  }
}
async function lookupBaseForm(word:string) {
  return (await lookup(word,__dirname))?.base;
}
function sharedAssist(q:Query) {
  return exclusiveAI(() => assist(q,connection));
}
async function captureBase(term: string) {
  if (!/^[a-z]+(?:['’-][a-z]+)*$/i.test(term)) return;
  try {
    const hit = await lookup(term,__dirname);
    return hit && identity(hit.base) !== identity(term) ? hit.base : undefined;
  } catch (error) {
    console.warn("当前无法查找收录词的原形。",error);
  }
}
async function browserCommand(route: string, payload: any) {
  const version = payload?.assistant?.version;
  const current = {
    version: typeof version === "string" && /^\d{1,5}(?:\.\d{1,5}){2,3}$/.test(version) ? version : null,
    protocol: Number.isSafeInteger(payload?.assistant?.protocol) ? payload.assistant.protocol as number : null,
    fluentReadEnabled: typeof payload?.assistant?.fluentReadEnabled === "boolean" ? payload.assistant.fluentReadEnabled as boolean : null,
  };
  assistantVerifiedAt = Date.now();
  if (assistant?.version !== current.version || assistant?.protocol !== current.protocol ||
      assistant?.fluentReadEnabled !== current.fluentReadEnabled || route === "/ping") {
    assistant = current;
    notify();
  }
  if (route === "/ping") return { desktopVersion: app.getVersion(), protocol: browserProtocol };
  if (route === "/save" || ((route.startsWith("/capture") || route.startsWith("/reencounter") || route === "/meaning-exposure") &&
      (current.protocol !== browserProtocol || !current.version)))
    throw Error("浏览器助手版本不配套。请在拾页的「连接浏览器」里打开本版本的扩展文件夹并重新加载。");
  if (route === "/meaning-exposure") return library.exposeMeaning({id:payload.id,at:payload.at,question:"browser-meaning",translation:payload.translation});
  if (route === "/capture-split") return splitCapture(payload);
  if (route === "/capture-details" || route === "/capture-edit") {
    const records: Card[] = (await library.read()).records;
    const row = records.find(item => item.id === payload.id);
    if (!row) throw Error("这个义项已变更，请重新收录或打开表达库。");
    if (route === "/capture-details") return {translation:row.translation,pending:!!row.pendingMeaning,
      express:row.expression?.enabled ?? false,scene:row.expression?.scene ?? ""};
    if (typeof payload.scene !== "string" || payload.scene.length > 1600 || typeof payload.express !== "boolean")
      throw Error("请核对表达目标和使用场景。");
    let id = row.id;
    if (row.pendingMeaning) {
      const resolved = await library.resolveMeaning({id,translation:payload.translation,senseId:payload.senseId});
      if (resolved.state === "choose") return resolved;
      id = resolved.id;
    } else if (payload.translation !== row.translation) {
      await library.editMeaning({id,translation:payload.translation,correctSense:payload.correctSense === true});
    }
    if (payload.express || payload.scene || row.expression?.enabled || row.expression?.scene)
      await library.mutate((state:Awaited<ReturnType<typeof library.read>>) =>
        mutateExpression(state,{operation:"goal",cardId:id,enabled:payload.express,scene:payload.scene}));
    notify();
    return {state:"saved",id};
  }
  if (route === "/reencounter-credit" || route === "/reencounter-amend") {
    const result = await library.mutate((state:Awaited<ReturnType<typeof library.read>>) => route === "/reencounter-credit"
      ? applyEncounterCredit(state,payload) : amendEncounter(state,payload));
    notify();
    return result;
  }
  const clip = validateEncounter(payload);
  if (route === "/reencounter") {
    const base = await captureBase(clip.text);
    const result = await library.mutate((state:Awaited<ReturnType<typeof library.read>>) => rememberEncounter(state,clip,{...payload,base}));
    notify();
    return result;
  }
  if (["/probe", "/history", "/meaning"].includes(route)) {
    const records: Card[] = (await library.read()).records;
    const base = await captureBase(clip.text);
    const terms = new Set([identity(clip.text),...(base ? [identity(base)] : [])]);
    const rows = records.filter(row => !row.pendingMeaning && terms.has(identity(row.text)));
    const prior = rows.filter(row => priorMeaning(row, clip));
    if (route === "/probe") return {
      known: prior.length === 1,
      tryNew: !payload.pageTranslation && rows.some(row => row.learning && stageOf(row) !== "recall") &&
        !rows.some(row => [row, ...(row.encounters || [])].some(e => e.context === clip.context)),
      hasHistory: rows.length > 0,
      step: prior.length === 1 ? prior[0].step : 0,
      reencounterSenses: payload.type === "web" ? rows.filter(row => !row.waitingForSource)
        .map(({id,text,translation,context}) => ({id,text,translation,context})) : [],
    };
    if (route === "/history") return rows.flatMap(row => [row, ...(row.encounters || [])])
      .slice(-3).map(({ context, translation }) => ({ context, translation }));
    if (prior.length === 1) return { meaning: priorMeaning(prior[0], clip), senseId:prior[0].id,from: "上次收录的释义 · 请核对本句" };
    const usage = localUsage(clip.text, clip.context);
    if (usage) return { meaning: usage.meaning, from: "本地用法提示" };
    return offlineMeaning(clip.text);
  }
  if (route === "/explain" || route === "/translate")
    return sharedAssist({
      kind: route === "/explain" ? "expression" : "paragraph",
      text: route === "/explain" ? clip.text : clip.context,
      context: clip.context,
      ...(payload.type === "interface"
        ? { surface: "interface" as const }
        : {}),
    });
  if (route === "/capture") {
    if (payload.independent === true) {
      if (payload.pageTranslation) throw Error("请先独立回想，再记录新的语境。");
      if (payload.reading && (typeof payload.reading !== "string" || payload.reading.length > 500))
        throw Error("请用 500 字以内写下本次理解。");
    }
    const result = await capture({
      ...clip,
      translation: payload.translation,
      kind: payload.kind,
      senseId: payload.senseId,
      deferMeaning: payload.deferMeaning === true,
      independent: payload.independent === true,
      saveForLater: payload.saveForLater === true,
      meaningShown: payload.meaningShown === true || typeof payload.senseId === "string",
      requestId: payload.requestId,
      smartMerge: payload.smartMerge === true,
      lookupMissing: payload.lookupMissing === true,
      automaticMeaning: payload.automaticMeaning === true,
      refineAfterCapture: payload.refineAfterCapture === true,
    });
    if (!firstCapture && result.state !== "choose") {
      firstCapture = { text: clip.text, context: clip.context, pending: result.state === "pending" };
      notify();
    }
    return result.state === "choose" && payload.type === "web"
      ? {...result,senses:result.senses.map((sense: object) => ({...sense,canReencounter:true}))}
      : result;
  }
  throw Error("未知学习操作。");
}
ipcMain.handle("folio:study", async (event, cmd: string, data: any) => {
  trusted(event);
  switch (cmd) {
    case "windowMode":
      if (!["compact","lesson","expanded"].includes(data)) throw Error("窗口模式无效。");
      setWindowMode(data);
      return;
    case "windowAction":
      return windowAction(data);
    case "moveExpandedWindow":
      if (windowMode === "expanded" && !expandedRestoredBounds &&
          Number.isSafeInteger(data?.x) && Number.isSafeInteger(data?.y)) {
        win?.setPosition(data.x, data.y);
      }
      return;
    case "read":
      return library.read();
    case "captureClipboard":
      return classifyCaptureText(clipboard.readText());
    case "captureOptions":
      return captureOptions(data);
    case "captureBatch":
      return pendingBatch(data);
    case "captureNotes":
      return capturePrefs.read().notes;
    case "undoCaptureRefinement":
      return undoRefinement(data);
    case "captureSplit":
      return splitCapture(data);
    case "encounterAmend": {
      const result = await library.mutate((state:Awaited<ReturnType<typeof library.read>>) => amendEncounter(state,data));
      notify();
      return result;
    }
    case "startup":
      return setStartup(data);
    case "translationConnection":
      if (data !== undefined) translationKey = data === null ? null : validateTranslationKey(data);
      return !!translationKey;
    case "translateMeaning": {
      const key = translationKey;
      const candidate = await translateMeaning(data,key);
      if (key !== translationKey) throw Error("翻译 API 连接已更改，请重新获取候选释义。");
      return candidate;
    }
    case "coachPreview":
      return coach.preview(data);
    case "newExample":
      return exclusiveAI(() => coach.newExample(data));
    case "judgeExample":
      return exclusiveAI(() => coach.judgeExample(data));
    case "coachPrepare":
      return exclusiveAI(() => coach.prepare(data));
    case "coachFeedback":
      return exclusiveAI(() => coach.feedback(data));
    case "judgeMeaning":
      return coach.judgeMeaning(data);
    case "judgeExpression":
      return exclusiveAI(() => judgeExpression(data, () => library.read(), () => connection, undefined,
        lookupBaseForm));
    case "meaningPreferences":
      return library.configure({ ...(data?.mode !== undefined ? {meaningMode:data.mode} : {}),
        ...(data?.autoSpeak !== undefined ? {autoSpeak:data.autoSpeak} : {}),
        ...(data?.autoAdvance !== undefined ? {autoAdvance:data.autoAdvance} : {}),
        ...(data?.ai !== undefined ? {meaningAI:data.ai} : {}) });
    case "meaningChoices": {
      const {records} = await library.read();
      const row = records.find((item:Card) => item.id === data?.id && item.learning && !item.pendingMeaning);
      if (!row) throw Error("这张卡已变更，请重新打开复习。");
      const focus = focusOf(row);
      if (focus.translation !== data.reference) throw Error("释义已更新，请重新打开复习。");
      const [dictionary,target] = await Promise.all([
        dictionaryMeanings(__dirname).catch(() => []),
        focus.context === row.text ? lookup(row.text,__dirname).catch(() => null) : null,
      ]);
      return buildMeaningChoices({...row,context:focus.context},focus.translation,records,dictionary,Math.random,target?.fullMeaning);
    }
    case "reviewWarmup":
      return library.warmup(data);
    case "reviewIssue":
      return library.flagReviewIssue(data);
    case "reviewMastery":
      return library.masterReview(data);
    case "showPrompt":
      return library.showPrompt(data);
    case "meaningExposure":
      return library.exposeMeaning(data);
    case "dayOption":
      return library.dayOption(data);
    case "meaningAttempt":
      return library.meaning(data);
    case "acceptedMeaning":
      return library.acceptedMeaning(data);
    case "resolveMeaningIssue":
      return library.resolveMeaningIssue(data);
    case "weeklyTarget":
      return library.configure({weeklyTarget:data});
    case "reminderTime":
      return library.configure({reminderTime:data, announcedDate:undefined, mutedDate:undefined, snoozeUntil:undefined});
    case "reminder": {
      const applied = await library.reminder(data);
      if (applied && data === "announce") {
        const {records,preferences} = await library.read();
        const limit = "dailyLoad" in preferences ? preferences.dailyLoad ?? 5 : 5;
        const goal = "focusGoal" in preferences ? preferences.focusGoal : undefined;
        const count = planFolioDay(records,limit,Date.now(),goal,undefined,preferences).queue.length;
        if (!count) return applied;
        const message = `今日还剩 ${count} 条，点击开始或续做。`;
        if (tray && process.platform === "win32") {
          tray.displayBalloon({
            title: "拾页 · 今日学习",
            content: message,
          });
        } else if (Notification.isSupported()) {
          const reminder = new Notification({title:"拾页 · 今日学习",body:message});
          studyNotification?.close();
          studyNotification = reminder;
          reminder.once("click",openPlannedLesson);
          reminder.once("close",() => {if (studyNotification === reminder) studyNotification = null;});
          reminder.show();
        } else if (win?.isMinimized()) win.flashFrame(true);
      }
      return applied;
    }
    case "capture":
      return capture(data);
    case "resolveMeaning": {
      const result = await library.resolveMeaning(data);
      if (result.state !== "choose") notify();
      return result;
    }
    case "editMeaning": {
      const row = await library.editMeaning(data);
      notify();
      return row;
    }
    case "level":
      return library.configure(data === "" ? { chosenLevel: false } : { level: data, chosenLevel: true });
    case "wordCheck":
      return library.wordCheck(data);
    case "sourceReading":
      return library.mutate((state:any) => {
        const row = state.records.find((c:any) => c.id === data.id);
        if (!row || ![row,...(row.encounters || [])].some(s => s.url && s.url === data.url)) throw Error("原文出处已变动。");
        row.sourceReadings = [...(row.sourceReadings || []),{at:Date.now(),url:data.url}];
      });
    case "replay":
      return library.replay(data);
    case "sourceLesson":
      return library.sourceLesson(data);
    case "moveSource":
      return library.moveSource(data);
    case "lesson":
      return library.lesson(data);
    case "correction":
      return library.correction(data);
    case "focusGoal":
      return library.configure({focusGoal:data});
    case "dailyLoad":
      return library.configure({dailyLoad:data});
    case "memo":
      return library.saveMemo(data.id, data.fields);
    case "expression": {
      let grade = data?.grade;
      if (data?.operation === "check") {
        const store = await library.read();
        const card = (store.records as Card[]).find(row => row.id === data.cardId);
        const attempt = card?.expression?.attempts.find(entry => entry.requestId === data.attemptId);
        if (!attempt || attempt.needsReview) throw Error("这条造句待核对的依据已变化，请重新打开表达卡。");
        if (attempt.checkedAt !== undefined) return {state:"duplicate",equivalent:attempt.equivalent === true && !attempt.second};
        grade = await exclusiveAI(() => judgeExpression(data, () => library.read(), () => connection, undefined,
          lookupBaseForm));
      }
      const result = await library.mutate((state:Awaited<ReturnType<typeof library.read>>) => mutateExpression(state,data,Date.now(),(current,card,now) => {
        const preferences = current.preferences;
        const plan = planFolioDay(current.records,preferences.dailyLoad ?? 5,now,preferences.focusGoal,card.id,preferences);
        return (plan.queue as Card[]).some(task => task.id === card.id && task.expressionTask);
      },grade));
      return {...result,...(grade ? {note:grade.note} : {})};
    }
    case "review":
      return library.review(data.id, data.rating);
    case "update":
      return library.update(data.id, data.action);
    case "import":
      return library.import(data);
    case "importResolve":
      return library.importFolio(data.backup,data.choices);
    case "pair":
      clipboard.writeText(await companion.pair());
      linkError = "";
      return true;
    case "linkError":
      return linkError;
    case "linkStatus":
      return { desktopVersion: app.getVersion(), assistantVersion: assistant?.version ?? null,
        protocol: browserProtocol, assistantProtocol: assistant?.protocol ?? null, assistantVerifiedAt,
        connected: !!assistant, fluentReadEnabled: assistant?.fluentReadEnabled ?? null,
        compatible: assistant?.protocol === browserProtocol && !!assistant.version,
        firstCapture, migration: library.migrationStatus(), issues: linkError || undefined };
    case "openRange": {
      const url = new URL(sourceLink(data.url));
      if (!Number.isFinite(data.start) || !Number.isFinite(data.end) || data.start < 0 || data.end <= data.start || data.end > 9999999)
        throw Error("字幕起止时间无效。");
      if (url.hostname === "www.youtube.com" && url.pathname === "/watch") {
        const id = url.searchParams.get("v");
        await shell.openExternal("https://www.youtube.com/embed/" + id + "?autoplay=1&start=" + Math.floor(data.start) + "&end=" + Math.ceil(data.end));
      } else {
        if (!/\.(mp4|webm|ogg|mp3|m4a)$/i.test(url.pathname)) throw Error("播放器仅支持定位起点。");
        url.hash = "t=" + data.start + "," + data.end;
        await shell.openExternal(url.href);
      }
      return;
    }
    case "open": {
      const url = sourceLink(data);
      if (!url) throw Error("没有可打开的来源。");
      await shell.openExternal(url);
      return;
    }
    default:
      throw Error("未知学习操作。");
  }
});
function trusted(event: IpcMainInvokeEvent) {
  const frame = event.senderFrame;
  if (
    !frame ||
    !win ||
    event.sender !== win.webContents ||
    frame !== event.sender.mainFrame ||
    resolve(fileURLToPath(frame.url)) !== resolve(page)
  )
    throw Error("未知窗口请求。");
}
ipcMain.handle("folio:connect", (event, c: Connection) => {
  trusted(event);
  connection = validateConnection(c);
});
ipcMain.handle("folio:lookup", (event, text: string) => {
  trusted(event);
  return lookup(text, __dirname);
});
ipcMain.handle("folio:disconnect", (event) => {
  trusted(event);
  connection = null;
});
ipcMain.handle("folio:status", (event) => {
  trusted(event);
  return (
    connection && { provider: connection.provider, model: connection.model }
  );
});
ipcMain.handle("folio:clipboard", (event) => {
  trusted(event);
  const text = clipboard.readText();
  if (text.length > 400000) throw Error("剪贴板内容过大，请仅复制所需正文。");
  return text;
});
ipcMain.handle("folio:folder", async (event) => {
  trusted(event);
  const folder = mac && app.isPackaged
    ? await publishMacCompanion(process.resourcesPath, app.getPath("userData"))
    : join(__dirname, "browser-companion");
  const err = await shell.openPath(folder);
  if (err) throw Error("无法打开浏览器扩展目录：" + err);
});
ipcMain.handle("folio:assist", async (event, q: Query) => {
  trusted(event);
  return sharedAssist(q);
});
type WindowMode = "compact" | "lesson" | "expanded";
const windowSizes = {
  compact: { width: 376, height: 258 },
  lesson: { width: 454, height: 554 },
  expanded: { width: 940, height: 700 },
};
const expandedMinimum = { width: 680, height: 520 };
const windowStateFile = join(app.getPath("userData"), "window-state.json");
let windowMode: WindowMode = "compact";
let compactPos: Point | null = null;
let savedCompactPos: Point | null = null;
let compactMoveTimer: ReturnType<typeof setTimeout> | undefined;
let expandedRestoredBounds: Rectangle | null = null;

function workAreaFor(bounds: Rectangle) {
  return screen.getDisplayMatching(bounds).workArea;
}

function compactBounds(): Rectangle {
  if (compactPos) {
    const bounds = { ...compactPos, ...windowSizes.compact };
    return clampBoundsToWorkArea(bounds, workAreaFor(bounds));
  }
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  return anchorNearPoint({ x: area.x + area.width - 12, y: area.y + area.height - 12 }, windowSizes.compact, area);
}

function persistCompactPosition({ x, y }: Point) {
  compactPos = { x, y };
  if (savedCompactPos?.x === x && savedCompactPos.y === y) return;
  try {
    saveWindowState(windowStateFile, compactPos);
    savedCompactPos = compactPos;
  } catch (error) {
    console.warn("Could not save the Folio window position:", error);
  }
}

function rememberCompactPosition() {
  clearTimeout(compactMoveTimer);
  if (!win || windowMode !== "compact") return;
  const bounds = win.getBounds();
  const clamped = clampBoundsToWorkArea({ ...bounds, ...windowSizes.compact }, workAreaFor(bounds));
  if (clamped.x !== bounds.x || clamped.y !== bounds.y ||
      clamped.width !== bounds.width || clamped.height !== bounds.height) win.setBounds(clamped);
  persistCompactPosition(clamped);
}

function resizeForMode(window: BrowserWindow, bounds: Rectangle, area: Rectangle, resizable: boolean) {
  window.setResizable(true);
  window.setMinimumSize(0, 0);
  window.setBounds(bounds);
  if (resizable) {
    window.setMinimumSize(Math.min(expandedMinimum.width, area.width), Math.min(expandedMinimum.height, area.height));
  } else window.setResizable(false);
}

function setWindowMode(mode: WindowMode) {
  if (!win || mode === windowMode) return;
  if (windowMode === "compact") rememberCompactPosition();
  const compact = compactBounds();
  const area = workAreaFor(compact);
  const bottomRight = { x: compact.x + compact.width, y: compact.y + compact.height };
  windowMode = mode;
  expandedRestoredBounds = null;
  resizeForMode(win, mode === "compact" ? compact : anchorNearPoint(bottomRight, windowSizes[mode], area),
    area, mode === "expanded");
  win.setAlwaysOnTop(mode !== "expanded");
}

function windowAction(action: unknown) {
  if (!win) return;
  switch (action) {
    case "minimize":
      win.minimize();
      return;
    case "close":
      win.close();
      return;
    case "toggleMaximize": {
      if (windowMode !== "expanded") return false;
      const current = win.getBounds();
      const area = workAreaFor(current);
      const restored = expandedRestoredBounds;
      expandedRestoredBounds = restored ? null : current;
      resizeForMode(win, restored ? clampBoundsToWorkArea(restored, area) : area, area, !!restored);
      return !restored;
    }
    default:
      throw Error("窗口操作无效。");
  }
}

function reclampWindows() {
  if (!win) return;
  if (windowMode === "compact") {
    rememberCompactPosition();
    return;
  }
  if (compactPos) persistCompactPosition(compactBounds());
  const current = win.getBounds();
  const area = workAreaFor(current);
  resizeForMode(win, expandedRestoredBounds ? area : clampBoundsToWorkArea(current, area),
    area, windowMode === "expanded" && !expandedRestoredBounds);
}
function removeTray() {
  tray?.destroy();
  tray = null;
}
function revealWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  removeTray();
}
function openPlannedLesson() {
  revealWindow();
  win?.webContents.send("folio:start-daily");
}
function hideToTray(window: BrowserWindow) {
  const icon = join(__dirname, "tray.png");
  tray = new Tray(mac ? nativeImage.createFromPath(icon).resize({width:18,height:18}) : icon);
  tray.setToolTip("拾页 · 日常英语学习");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "打开拾页", click: revealWindow },
    { label: "退出拾页", click: () => app.quit() },
  ]));
  if (!mac) {
    tray.on("click", revealWindow);
    tray.on("balloon-click", openPlannedLesson);
  }
  window.hide();
}
function open() {
  savedCompactPos = compactPos = loadWindowState(windowStateFile);
  const window = new BrowserWindow({
    ...compactBounds(),
    alwaysOnTop: true,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    backgroundColor: "#00000000",
    icon: join(__dirname, "icon.png"),
    title: "拾页 · 日常英语学习",
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win = window;
  window.on("moved", () => {
    if (windowMode !== "compact") return;
    clearTimeout(compactMoveTimer);
    compactMoveTimer = setTimeout(rememberCompactPosition, 250);
  });
  let closePromptOpen = false;
  window.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    if (closePromptOpen) return;
    closePromptOpen = true;
    void dialog.showMessageBox(window, {
      title: "关闭拾页",
      message: "关闭窗口后，拾页要继续运行吗？",
      detail: mac ? "浏览器助手和学习提醒会继续工作。可从菜单栏或程序坞重新打开拾页。" : "在后台运行时，浏览器助手和学习提醒继续工作。可从任务栏通知区域重新打开拾页。",
      buttons: ["在后台运行", "完全退出", "取消"],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    }).then(({ response }) => {
      if (quitting || win !== window) return;
      if (response === 0) hideToTray(window);
      if (response === 1) app.quit();
    }).catch((error: Error) => {
      removeTray();
      dialog.showErrorBox("无法关闭拾页", error.message);
    }).finally(() => {
      closePromptOpen = false;
    });
  });
  window.on("session-end", () => { rememberCompactPosition(); quitting = true; });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.webContents.session.setPermissionRequestHandler(
    (_contents, _permission, answer) => answer(false),
  );
  win.on("closed", () => {
    win = null;
    connection = null;
    translationKey = null;
  });
  win.once("ready-to-show", () => {
    if (startInTray) hideToTray(window);
    else window.showInactive();
  });
  void win.loadFile(page);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", (_event, args) => {
    if (args.includes(loginArgument)) return;
    startInTray = false;
    revealWindow();
  });
  app.on("before-quit", () => { rememberCompactPosition(); quitting = true; });
  app.on("will-quit", () => {globalShortcut?.unregisterAll(); batch?.controller.abort(); removeTray(); studyNotification?.close();});
  app.whenReady().then(async () => {
    if (mac) {
      if (startupAvailable) startInTray = app.getLoginItemSettings().wasOpenedAtLogin;
      Menu.setApplicationMenu(Menu.buildFromTemplate([
        {role:"appMenu"},
        {label:"编辑",role:"editMenu"},
        {label:"窗口",submenu:[{role:"minimize"},{role:"close"}]},
      ]));
      app.on("activate", () => { if (tray || win?.isMinimized()) revealWindow(); });
    } else Menu.setApplicationMenu(null);
    const folder = app.getPath("userData");
    await mkdir(folder, { recursive: true });
    library = desktopStore(folder);
    capturePrefs = captureSettings(join(folder, "capture-settings.json"));
    coach = dailyCoach(folder, () => library.read(), () => connection, undefined, undefined,
      lookupBaseForm);
    companion = new Companion(folder, browserCommand);
    try {
      await companion.resume();
    } catch (e) {
      linkError = (e as Error).message;
    }
    open();
    const {enabled, shortcut} = capturePrefs.read();
    if (enabled && !registerCaptureShortcut(shortcut)) {
      shortcutWarning = "速记快捷键已被占用，可在设置中更换。";
    }
    powerMonitor.on("resume", notify);
    screen.on("display-metrics-changed", reclampWindows);
    screen.on("display-added", reclampWindows);
    screen.on("display-removed", reclampWindows);
  });
  app.on("window-all-closed", () => app.quit());
}
