import { DesktopUnavailable, localRequest } from "./rpc.js";
import { sourceLink, videoStamp, translationLabel } from "./src/learning/encounter.js";
import { collectEncounter, downloadEncounter } from "./src/ui/folio-export.js";
import { fluentReadPermission } from "./fluentread-permissions.js";
import { captureActions, captureMeaning } from "./capture.js";
import { kindFor } from "./here.js";
const $ = (id) => document.getElementById(id);
let clip = null,
  token = "",
  assisted = false,
  revision = 0, acquisition = 0;
async function send(route, data) {
  if (!token) $("pairing").open = true;
  return localRequest(route, data, token);
}
function message(text) {
  $("status").textContent = text;
}
function bind(b, fn) {
  b.onclick = async () => {
    if (b.disabled) return;
    b.disabled = true;
    try {
      await fn();
    } catch (e) {
      message(e.message);
    } finally {
      b.disabled = false;
    }
  };
}
const click = (id, fn) => bind($(id), fn);
function button(label, fn) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  bind(b, fn);
  return b;
}
function showDefer() {
  $("defer").hidden = !!$("meaning").value.trim();
}
const capture = captureActions({
  area: $("capture-actions"), button, send, message,
  onSaved: () => {
    $("reading").hidden = true;
    $("independent").hidden = true;
    $("defer").hidden = true;
  },
  onMissingMeaning: () => {
    $("meaning").focus();
    message("请填写新义项在原句中的意思，再收录。");
  },
  async onFailure(error, request, route) {
    if (route || !(error instanceof DesktopUnavailable)) return;
    const { translation, kind, reading, independent, deferMeaning, senseId, ...selected } = request;
    try {
      await openPage({ clip: selected, meaning: translation, kind, reading }, { error: error.message, payload: request });
    } catch (handoffError) {
      message(`尚未确认收录。${error.message} ${handoffError.message}`);
    }
  },
});
function payload() {
  const text = $("term").value.trim();
  if (!clip || !text || !clip.context.includes(text))
    throw Error("请从当前英文原句中选取想学的部分。");
  return { ...clip, text };
}
function resetTerm() {
  revision++;
  capture.reset();
  assisted = !!clip?.pageTranslation;
  $("independent").hidden = true;
  $("reading").hidden = true; $("reading").value = "";
  $("answer").textContent = "";
  $("meaning").value = "";
  $("known").textContent = "";
  const t = $("term").value.trim();
  if (clip?.pageTranslation && t === clip.context) $("meaning").value = clip.pageTranslation.value;
  $("kind").value = kindFor(t);
  showDefer();
}
async function probe() {
  const v = revision;
  if (assisted || !token || !clip || !$("term").value.trim()) return;
  const state = await send("probe", payload());
  if (v !== revision || assisted) return;
  if (state.reencounterSenses?.length) {
    $("known").textContent = "以前收录过这个写法，可记录这次重遇。";
    return;
  }
  $("reading").hidden = !state.tryNew;
  $("independent").textContent = state.tryNew ? "记录这次独立理解" : "我看懂了 · 记下重遇";
  $("known").textContent = state.tryNew ? "先根据这一次的语境写下意思，或按需展开帮助。" : state.known
    ? state.step >= 2
      ? "你已经隔次记得过这个表达。这一句也能独立理解吗？"
      : "这个表达以前收录过。先回想它在这里的意思。"
    : "先看原句，卡住时再展开帮助。";
  $("independent").hidden = !state.known && !state.tryNew;
}
async function acquire() {
  const attempt = ++acquisition;
  revision++;
  capture.reset();
  clip = null;
  $("study").hidden = true;
  $("source").textContent = "";
  message("");
  let result;
  try {
    result = await collectEncounter($("provider").value);
  } catch (error) {
    if (attempt === acquisition) throw error;
    return;
  }
  if (attempt !== acquisition) return;
  clip = result;
  const pair = clip.pageTranslation;
  $("page-translation").hidden = !pair;
  $("page-translation").textContent = pair ? translationLabel(pair.provider) + " · 段落译文　" + pair.value : "";
  $("study").hidden = false;
  $("reencounter").hidden = clip.type !== "web";
  $("source").textContent =
    clip.type === "video"
      ? videoStamp(clip.url) + " · " + clip.title
      : clip.title;
  $("context").textContent = clip.context;
  $("term").value = clip.text;
  resetTerm();
  if (token) await probe();
  else $("pairing").open = true;
}
$("context").onmouseup = () => {
  const s = getSelection(),
    t = s?.toString().trim();
  if (
    t &&
    t.length <= 600 &&
    s.rangeCount &&
    $("context").contains(s.getRangeAt(0).commonAncestorContainer)
  ) {
    $("term").value = t;
    resetTerm();
    probe().catch((e) => message(e.message));
  }
};
let timer;
$("term").oninput = () => {
  resetTerm();
  clearTimeout(timer);
  timer = setTimeout(() => probe().catch((e) => message(e.message)), 250);
};
$("meaning").oninput = () => {
  revision++;
  assisted = true;
  $("reading").hidden = true;
  $("independent").hidden = true;
  capture.reset();
  showDefer();
};
$("kind").onchange = capture.reset;
$("reading").oninput = capture.reset;
for (const [id, route] of [
  ["lookup", "meaning"],
  ["explain", "explain"],
  ["translate", "translate"],
]) {
  click(id, async () => {
    const p = payload(),
      v = revision;
    assisted = true;
    $("reading").hidden = true;
    $("independent").hidden = true;
    message("正在查询…");
    const result = await send(route, p);
    if (v !== revision) return;
    message("");
    if (route === "meaning") {
      $("answer").textContent = result
        ? result.from
        : "本地词典未收录这个表达。可以写下自己的理解，或请 AI 解释。";
      if (result) {
        $("meaning").value = result.meaning;
        if (result.senseId) await send("meaning-exposure",{id:result.senseId,at:Date.now(),translation:result.meaning});
      }
    } else if (route === "explain") {
      $("answer").textContent = "AI 语境解释";
      $("meaning").value = result;
    } else {
      $("answer").textContent = "整句译文 · " + result;
      if (p.text === p.context) $("meaning").value = result;
    }
    capture.reset();
    showDefer();
  });
}
async function save({ independent = false, deferMeaning = false, saveForLater = false } = {}) {
  const p = payload(), expected = revision;
  let translation = $("meaning").value.trim();
  const meaningShown = !independent && !!translation;
  if (!independent && !deferMeaning && !translation) {
    message("正在查找释义…");
    try { translation = (await send("meaning",p))?.meaning; } catch { /* Capture can still save the original. */ }
    if (revision !== expected) return;
  }
  const reading = independent && !$("reading").hidden ? $("reading").value.trim() : "";
  if (independent && !$("reading").hidden && !reading) throw Error("请先写下你对当前用法的理解。");
  assisted = true;
  await capture.save({
    ...p,
    reading,
    ...captureMeaning(deferMeaning ? "" : translation,independent),
    independent,
    meaningShown,
    kind: $("kind").value,
    ...(saveForLater ? {saveForLater:true} : {}),
  });
}
click("save", save);
click("save-for-later", () => save({saveForLater:true}));
click("reencounter", async () => {
  const p = payload(), viewed = revision;
  const {reencounterSenses} = await send("probe",p);
  if (viewed === revision) capture.showEncounters(reencounterSenses,p);
});
click("defer", () => save({ deferMeaning: true }));
click("independent", () => save({ independent: true }));
click("file", () => {
  downloadEncounter({ ...payload(), meaning: $("meaning").value.trim(), kind: $("kind").value });
  message("可在桌面端「手动摘录」打开此片段。");
});
const assistantVersion = chrome.runtime.getManifest().version;
async function checkConnection() {
  const desktop = await send("ping", {});
  $("connection-status").textContent = `桌面端 ${desktop.desktopVersion} · 浏览器助手 ${assistantVersion} · 已连接`;
}
$("connection-status").textContent = `浏览器助手 ${assistantVersion}`;
click("pair", async () => {
  const old = token;
  token = $("token").value.trim();
  try {
    await checkConnection();
  } catch (e) {
    token = old;
    throw e;
  }
  await chrome.storage.local.set({ folioPair: token });
  $("token").value = "";
  $("pairing").open = false;
  message("已连接桌面学习库。");
  await probe();
});
$("provider").onchange = async () => {
  try {
    const provider = $("provider").value;
    await chrome.storage.local.set({ folioSource: provider });
    await acquire();
  } catch (e) { message(e.message); }
};
click("again", acquire);
click("shortcut", () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));
chrome.commands.getAll().then(commands => {
  const shortcut = commands.find(command => command.name === "study-here")?.shortcut;
  if (shortcut) $("shortcut-hint").textContent = `在页面按 ${shortcut} 原位学习。`;
});
const fluentReadToggle = $("fluentread-toggle");
const fluentReadStatus = $("fluentread-status");
function showFluentReadState(enabled) {
  fluentReadToggle.dataset.enabled = String(enabled);
  fluentReadToggle.textContent = enabled ? "停用浮窗收录" : "启用浮窗收录";
  fluentReadToggle.disabled = false;
}
fluentReadToggle.onclick = async () => {
  fluentReadToggle.disabled = true;
  try {
    if (fluentReadToggle.dataset.enabled === "true") {
      await chrome.permissions.remove(fluentReadPermission);
    } else if (!await chrome.permissions.request(fluentReadPermission)) {
      fluentReadStatus.textContent = "尚未授权网页访问。";
      return;
    }
    const result = await chrome.runtime.sendMessage({ channel: "folio-fluentread-settings" });
    if (!result || result.error) throw Error(result?.error || "无法更新浮窗收录设置。");
    showFluentReadState(result.enabled);
    fluentReadStatus.textContent = result.enabled ? "已启用。刷新已打开的网页后即可使用。" : "浮窗收录已停用。";
    if (token) await checkConnection();
  } catch (error) {
    fluentReadStatus.textContent = error.message;
  } finally {
    fluentReadToggle.disabled = false;
  }
};
void chrome.permissions.contains(fluentReadPermission).then(showFluentReadState, (error) => {
  fluentReadToggle.textContent = "权限检查失败";
  fluentReadStatus.textContent = error.message;
});
async function openPage(chosen = null, initialCapture = null) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:\/\//.test(tab.url || ""))
    throw Error("请在普通网页或视频播放页打开。");
  const pageOf = (url) => sourceLink(url).replace(/&t=\d+s$|#t=\d+$/, "");
  if (chosen && pageOf(tab.url) !== pageOf(chosen.clip.url))
    throw Error("原页面已切换。可以保存片段文件。");
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [chrome.runtime.getURL("overlay.js"), chosen, initialCapture, tab.url],
    func: async (url, selection, capture, pageUrl) => {
      if (selection && location.href !== pageUrl) throw Error("原页面已切换。可以保存片段文件。");
      await (await import(url)).openOverlay(selection, capture);
      return true;
    },
  });
  if (frame?.result !== true) throw Error("原页面暂时无法打开学习卡。可以保存片段文件。");
  window.close();
}
click("here", openPage);
try {
  const saved = await chrome.storage.local.get(["folioPair", "folioSource"]);
  token = saved.folioPair || "";
  $("provider").value = saved.folioSource || "folio";
  await acquire();
} catch (e) {
  message(e.message);
}
if (token) {
  try {
    await checkConnection();
  } catch (error) {
    $("connection-status").textContent = `浏览器助手 ${assistantVersion} · ${error.message}`;
    $("pairing").open = true;
  }
}
