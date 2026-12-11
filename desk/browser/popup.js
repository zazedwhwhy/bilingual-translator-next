import { DesktopUnavailable, localRequest } from "./rpc.js";
import { sourceLink, videoStamp, translationLabel } from "./src/learning/encounter.js";
import { collectEncounter, downloadEncounter } from "./src/ui/folio-export.js";
import { fluentReadPermission } from "./fluentread-permissions.js";
import { captureActions, captureMeaning, highlightTerm, meaningTools, readAloud } from "./capture.js";
import { kindFor } from "./here.js";
const $ = (id) => document.getElementById(id);
let clip = null,
  token = "",
  assisted = false,
  automatic = false,
  manuallyEdited = false,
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
function button(label, fn, cls = "") {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  if (cls) b.className = cls;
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
    $("edit-meaning").open = true;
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
  automatic = manuallyEdited = false;
  $("independent").hidden = true;
  $("reading").hidden = true; $("reading").value = "";
  $("answer").textContent = "";
  $("meaning-tools").replaceChildren();
  $("meaning").value = "";
  $("known").textContent = "";
  const t = $("term").value.trim();
  assisted = !!clip?.pageTranslation && t === clip.context;
  if (clip) highlightTerm($("context"),clip.context,t);
  if (assisted) $("answer").textContent = $("meaning").value = clip.pageTranslation.value;
  $("kind").value = kindFor(t);
  showDefer();
}
async function probe() {
  const v = revision;
  if (assisted || !token || !clip || !$("term").value.trim()) return;
  const selected = payload();
  const [state, hit] = await Promise.all([send("probe",selected),send("meaning",selected).catch(() => null)]);
  if (v !== revision || assisted) return;
  if (hit?.meaning) {
    showMeaning(hit);
    if (hit.senseId) void send("meaning-exposure",{id:hit.senseId,at:Date.now(),translation:hit.meaning}).catch(() => {});
    if (state.reencounterSenses?.length) $("known").textContent = "以前收录过这个写法，可记录这次重遇。";
    return;
  }
  $("answer").textContent = "离线词典未找到，可直接收录或填写释义。";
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
function showMeaning(hit) {
  automatic = !!hit?.base;
  $("meaning").value = hit?.meaning || "";
  $("answer").textContent = hit?.meaning || "离线词典未找到，可直接收录或填写释义。";
  meaningTools($("meaning-tools"),hit,button,sense => {
    revision++;
    manuallyEdited = true;
    automatic = false;
    $("meaning").value = $("answer").textContent = sense;
    capture.reset();
    showDefer();
  });
  showDefer();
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
  manuallyEdited = true;
  automatic = false;
  $("answer").textContent = $("meaning").value.trim();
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
      v = ++revision;
    assisted = true;
    $("reading").hidden = true;
    $("independent").hidden = true;
    message("正在查询…");
    const result = await send(route, p);
    if (v !== revision) return;
    message("");
    if (route === "meaning") {
      if (result) {
        showMeaning(result);
        if (result.senseId) await send("meaning-exposure",{id:result.senseId,at:Date.now(),translation:result.meaning});
      } else showMeaning(null);
    } else if (route === "explain") {
      manuallyEdited = true;
      showMeaning({meaning:result});
    } else {
      $("answer").textContent = "整句译文 · " + result;
      if (p.text === p.context) $("meaning").value = result;
    }
    capture.reset();
    showDefer();
  });
}
async function save({ independent = false, deferMeaning = false, saveForLater = false } = {}) {
  const p = payload();
  const translation = $("meaning").value.trim();
  const meaningShown = !independent && !!translation;
  const reading = independent && !$("reading").hidden ? $("reading").value.trim() : "";
  if (independent && !$("reading").hidden && !reading) throw Error("请先写下你对当前用法的理解。");
  assisted = true;
  await capture.save({
    ...p,
    reading,
    ...captureMeaning(deferMeaning ? "" : translation,independent),
    independent,
    meaningShown,
    smartMerge:!independent && !deferMeaning,
    lookupMissing:!independent && !deferMeaning && !translation && !manuallyEdited,
    automaticMeaning:automatic && !deferMeaning,
    refineAfterCapture:!independent && !deferMeaning && !manuallyEdited,
    kind: $("kind").value,
    ...(saveForLater ? {saveForLater:true} : {}),
  });
}
click("save", save);
click("speak", () => readAloud(payload().text));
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
const bubbleToggle = $("selection-bubble"), bubbleStatus = $("bubble-status");
const settingsKeys = ["folioFluentReadPreference", "folioFluentReadEnabled", "folioSelectionBubble"];

async function changeWebsiteSetting(key, enabled) {
  if (enabled && !await chrome.permissions.request(fluentReadPermission)) throw Error("尚未授权网页访问。");
  await chrome.storage.local.set({[key]:enabled});
  const settings = await chrome.storage.local.get(settingsKeys);
  if (!(settings.folioFluentReadPreference ?? settings.folioFluentReadEnabled) && !settings.folioSelectionBubble)
    await chrome.permissions.remove(fluentReadPermission);
  const result = await chrome.runtime.sendMessage({channel:"folio-fluentread-settings"});
  if (!result || result.error) throw Error(result?.error || "无法更新划词设置。");
  showFluentReadState(result.enabled);
  bubbleToggle.checked = result.bubble;
  if (enabled) {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    const file = key === "folioSelectionBubble" ? "selection-bubble.js" : "fluentread.js";
    if (tab?.id && /^https?:/.test(tab.url || ""))
      await chrome.scripting.executeScript({target:{tabId:tab.id},files:[file]}).catch(() => {});
  }
  return result;
}

fluentReadToggle.onclick = async () => {
  fluentReadToggle.disabled = true;
  try {
    const result = await changeWebsiteSetting("folioFluentReadPreference",fluentReadToggle.dataset.enabled !== "true");
    fluentReadStatus.textContent = result.enabled ? "已启用浮窗收录。" : "浮窗收录已停用。";
    if (token) await checkConnection();
  } catch (error) {
    fluentReadStatus.textContent = error.message;
  } finally {
    fluentReadToggle.disabled = false;
  }
};
bubbleToggle.onchange = async () => {
  bubbleToggle.disabled = true;
  const enabled = bubbleToggle.checked;
  try {
    await changeWebsiteSetting("folioSelectionBubble",enabled);
    bubbleStatus.textContent = enabled ? "已开启。FluentRead 显示划词浮窗时将自动让位。" : "粉色小浮标已关闭。";
  } catch (error) {
    bubbleToggle.checked = !enabled;
    bubbleStatus.textContent = error.message;
  } finally { bubbleToggle.disabled = false; }
};
void Promise.all([chrome.permissions.contains(fluentReadPermission),chrome.storage.local.get(settingsKeys)])
  .then(([allowed, settings]) => {
    showFluentReadState(allowed && !!(settings.folioFluentReadPreference ?? settings.folioFluentReadEnabled));
    bubbleToggle.checked = allowed && settings.folioSelectionBubble === true;
    bubbleToggle.disabled = false;
  }, error => {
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
