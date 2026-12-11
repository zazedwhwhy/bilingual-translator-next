import { captureEncounter } from "./src/content/encounter.js";
import { sourceLink, videoStamp, translationLabel } from "./src/learning/encounter.js";
import { fluentReadSelection } from "./fluentread-card.js";
import { kindFor, requestHere } from "./here.js";
import { captureActions, captureMeaning, highlightTerm, meaningTools, readAloud } from "./capture.js";
import { downloadEncounter } from "./src/ui/folio-export.js";
let closePrevious;
function pointed(hover = [...document.querySelectorAll(":hover")].at(-1)) {
  const target =
    hover?.closest(
      'button,a,[role="button"],[role="alert"],[role="status"],label',
    ) ||
    (["BUTTON", "A"].includes(document.activeElement?.tagName)
      ? document.activeElement
      : null);
  if (
    !target ||
    target.closest(
      'textarea,[contenteditable]:not([contenteditable="false"]),[hidden],[aria-hidden="true"]',
    )
  )
    return null;
  const text = (target.innerText || target.getAttribute("aria-label") || "")
    .trim()
    .replace(/\s+/g, " ");
  if (!text || text.length > 400) return null;
  return {
    target,
    clip: {
      title: document.title.slice(0, 500),
      url: sourceLink(location.href),
      context: text,
      text,
      type: "interface",
    },
  };
}
export async function openOverlay(chosen, initialCapture) {
  const { folioSource = "folio" } = await chrome.storage.local.get("folioSource");
  closePrevious?.();
  let clip,
    problem = "",
    standalone = false,
    keepOpen = !!initialCapture,
    anchor;
  const sel = getSelection();
  if (sel?.rangeCount && !sel.isCollapsed)
    anchor = sel.getRangeAt(0).getBoundingClientRect();
  try {
    if (!chosen && folioSource === "fluentread") chosen = fluentReadSelection();
    if (chosen) clip = chosen.clip;
    else {
      try {
        clip = captureEncounter(folioSource);
      } catch (error) {
        if (folioSource !== "fluentread") throw error;
        try {
          clip = captureEncounter("folio");
          standalone = true;
        } catch {
          throw error;
        }
      }
    }
    if (chosen?.target) anchor = chosen.target.getBoundingClientRect();
  } catch (e) {
    const point = folioSource === "folio" && pointed();
    if (point) {
      clip = point.clip;
      anchor = point.target.getBoundingClientRect();
    } else problem = e.message;
  }
  const host = document.createElement("div");
  const listeners = new AbortController();
  host.setAttribute("data-bt-next", "folio-help");
  host.style.cssText =
    "all:initial!important;position:fixed!important;z-index:2147483647!important;display:block!important;";
  const root = host.attachShadow({ mode: "closed" });
  const css = document.createElement("style");
  css.textContent = `
    :host { color-scheme: light; }
    * { box-sizing: border-box; }
    .card {
      --ink: #4C2B37;
      --muted: #845D6B;
      --paper: #FFF6F9;
      --accent-soft: #FFE0EB;
      --rule: #ECC6D4;
      --berry: #943651;
      --primary-fill: #D1587E;
      --primary-hover: #BE496E;
      --primary-edge: #9E3858;
      --display-zh: "SF Pro Rounded", "Hiragino Maru Gothic ProN", "PingFang SC", "YouYuan", "Microsoft YaHei UI", sans-serif;
      --serif: "New York", Georgia, serif;
      width: min(350px, 92vw);
      max-height: min(440px, 76vh);
      overflow: auto;
      padding: 0 16px 12px;
      border-radius: 8px 8px 10px 10px;
      color: var(--ink);
      background: repeating-linear-gradient(transparent 0 23px, #bc759019 23px 24px),
        linear-gradient(135deg, var(--paper), #FFE9F0);
      box-shadow: 0 3px 0 -1px #e1a3b8, 1px 8px 22px #4c2b3750;
      font: 14px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Rounded", "PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei UI", sans-serif;
      scrollbar-color: #d698ac transparent;
      accent-color: #B94B6F;
    }
    ::selection { background: #FFE6A7; color: var(--ink); }
    header {
      position: relative;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin: 0 -16px 8px;
      padding: 22px 12px 4px 16px;
      border-bottom: 1px dashed #b97c90;
      background: #f8d6e2;
      font-family: var(--display-zh);
      font-weight: 700;
    }
    header::before {
      content: "";
      position: absolute;
      inset: 6px auto auto 50%;
      width: 100px;
      height: 12px;
      transform: translateX(-50%);
      background: radial-gradient(circle at 10px 6px, #fff5f8 4px, #c689a0 4.5px, transparent 5px)
        left center / 20px 12px repeat-x;
      pointer-events: none;
    }
    header::after {
      content: "";
      position: absolute;
      inset: 6px auto auto 14px;
      width: 56px;
      height: 15px;
      transform: rotate(-8deg);
      background: repeating-linear-gradient(100deg, transparent 0 5px, #fff3e980 5px 6px), #efaaaed9;
      clip-path: polygon(2% 0, 98% 4%, 95% 25%, 100% 47%, 96% 68%, 99% 100%, 0 96%, 4% 75%, 0 54%, 4% 29%);
      pointer-events: none;
    }
    p { margin: 8px 0; overflow-wrap: anywhere; }
    button, textarea, input { font: inherit; color: inherit; }
    button, textarea, input { border: 1px solid var(--rule); border-radius: 4px; background: var(--paper); }
    button {
      border: 1px solid #DFB0C1;
      border-radius: 6px;
      background: #FFF9FB;
      box-shadow: 0 1.5px 0 #E6BCCB;
      cursor: pointer;
      padding: 4px 8px;
      margin: 2px 4px 2px 0;
    }
    button:enabled:hover { background: var(--accent-soft); }
    button:enabled:active { box-shadow: 0 0.5px 0 #E6BCCB; }
    button:disabled { opacity: .55; cursor: default; }
    button.primary {
      background: var(--primary-fill);
      color: #fff;
      border-color: transparent;
      box-shadow: 0 2px 0 var(--primary-edge);
      font-weight: 700;
    }
    button.primary:enabled:hover { background: var(--primary-hover); }
    button.primary:enabled:active { box-shadow: 0 1px 0 var(--primary-edge); }
    :focus-visible { outline: 2px solid var(--berry); outline-offset: 2px; }
    textarea, input { width: 100%; padding: 4px 8px; }
    textarea { height: 56px; }
    input[type=checkbox] { width: auto; margin: 0 4px; }
    .original { font: 17px/1.5 var(--serif); }
    mark { background: #FFE6A7; color: var(--ink); padding-inline: 2px; }
    .meaning-line { font-weight: 700; white-space: pre-line; }
    .capture-tools, .sense-chips { display:flex; flex-wrap:wrap; gap: 2px 4px; align-items:center; }
    .ink-tool { background: transparent; border-color: transparent; box-shadow:none; color:var(--berry); }
    .sense-chips .ink-tool { background:#FFF9FB; border-color:#DFB0C1; }
    .sense-chips [aria-pressed="true"] { background:var(--accent-soft); border-color:var(--berry); }
    .dictionary-full { color:var(--muted); font-size:12px; }
    .dictionary-full p { white-space:pre-wrap; }
    .muted, small { color: var(--muted); }
    .muted { font-size: 12px; }
    .flag { color: var(--berry); }
    details { margin: 4px 0; }
    summary { cursor: pointer; }
    @media (prefers-contrast: more) {
      .card { --primary-fill: var(--primary-hover); }
    }
  `;
  root.append(css);
  const make = (tag, text = "") => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  const card = make("section");
  card.className = "card";
  card.setAttribute("aria-label", "拾页学习卡");
  const btn = (label, fn, className = "") => {
    const b = make("button", label);
    if (className) b.className = className;
    b.type = "button";
    b.onclick = async (e) => {
      if (!e.isTrusted || b.disabled) return;
      b.disabled = true;
      try {
        await fn();
      } catch (error) {
        status.textContent = error.message;
      } finally {
        b.disabled = false;
      }
    };
    return b;
  };
  const head = make("header", "拾页 · 随手学"),
    status = make("p", problem || "正在读取本地学习记录…");
  status.className = "flag";
  status.setAttribute("role", "status");
  head.append(btn("关闭 ×", close));
  card.append(head);
  root.append(card);
  document.documentElement.append(host);
  const outside = (e) => {
    if (!keepOpen && !e.composedPath().includes(host)) close();
  };
  const escape = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
  };
  function close() {
    listeners.abort();
    host.remove();
    document.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("keydown", escape, true);
    if (closePrevious === close) closePrevious = null;
  }
  closePrevious = close;
  document.addEventListener("pointerdown", outside, true);
  window.addEventListener("keydown", escape, true);
  host.style.setProperty(
    "left",
    Math.max(6, Math.min(innerWidth - 356, anchor?.left ?? innerWidth - 370)) +
      "px",
    "important",
  );
  if (anchor && innerHeight - anchor.bottom < 240 && anchor.top > 160)
    host.style.setProperty(
      "bottom",
      Math.max(6, innerHeight - anchor.top + 8) + "px",
      "important",
    );
  else
    host.style.setProperty(
      "top",
      Math.max(6, Math.min(innerHeight - 150, (anchor?.bottom ?? 12) + 8)) +
        "px",
      "important",
    );
  if (!clip) {
    if (folioSource !== "folio") { card.append(status); return; }
    card.append(
      status,
      btn("指向网页按钮或提示", () => {
        card.replaceChildren(make("small","移动鼠标指向控件 · Esc 取消"));
        host.style.setProperty("pointer-events","none","important");
        host.style.setProperty("top","auto","important");
        host.style.setProperty("bottom","8px","important");
        host.style.setProperty("left","8px","important");
        document.addEventListener(
          "pointermove",
          (event) => {
            if (!event.isTrusted || event.composedPath().includes(host)) return;
            const point = pointed(event.target);
            if (point) openOverlay(point);
          },
          { capture: true, signal: listeners.signal },
        );
      }),
      make("small", "也可以在桌面端「手动摘录」粘贴原句。"),
    );
    return;
  }
  if (chosen?.edit) {
    const actions = make("div");
    const meaning = make("textarea");
    meaning.maxLength = 12000;
    meaning.setAttribute("aria-label", "本义项的释义");
    const goal = make("input");
    goal.type = "checkbox";
    const goalLabel = make("label", "我想会用");
    goalLabel.append(goal);
    const correct = make("input");
    correct.type = "checkbox";
    const correctLabel = make("label", "原先理解错了，按正确意思重新首练");
    correctLabel.append(correct);
    const scene = make("input");
    scene.maxLength = 1600;
    scene.placeholder = "使用场景（选填）";
    scene.setAttribute("aria-label", scene.placeholder);
    let editId = chosen.edit.id;
    async function confirm(senseId) {
      const translation = meaning.value.trim();
      if (!translation) throw Error("请填写原句中这个表达的意思。");
      const result = await requestHere("capture-edit",{id:editId,translation,scene:scene.value.trim(),
        express:goal.checked,correctSense:correct.checked,senseId});
      if (result?.state === "choose") {
        actions.replaceChildren(...result.senses.map(sense => btn(`${sense.translation} · ${sense.context}`,
          () => confirm(sense.id))),btn("作为新义项保存",() => confirm("new")));
        status.textContent = "请先确认这句所属的义项。";
      } else if (result?.state === "saved" && result.id) {
        editId = result.id;
        correct.checked = false;
        correctLabel.hidden = false;
        actions.replaceChildren(btn("保存更改",() => confirm()));
        status.textContent = "已保存到表达库。";
      } else throw Error("桌面未确认更改，请重试。");
    }
    card.append(make("p",clip.context),status);
    try {
      const details = await requestHere("capture-details",{id:editId});
      meaning.value = details.translation;
      correctLabel.hidden = details.pending;
      goal.checked = details.express;
      scene.value = details.scene;
      actions.append(btn("保存更改",() => confirm()));
      card.append(meaning,correctLabel,goalLabel,scene,actions);
      status.textContent = "";
      if (details.translation) await requestHere("meaning-exposure",{id:editId,at:Date.now(),translation:details.translation});
    } catch (error) {
      status.textContent = error.message;
    }
    return;
  }
  let revision = 0, aided = false, automatic = false, manuallyEdited = false, lookupTimer;
  const original = make("p", clip.context);
  if (standalone) card.append(make("small", "当前选区使用拾页词典与 AI。"));
  if (clip.type === "video") card.append(make("small", videoStamp(clip.url)));
  original.className = "original";
  if (clip.contextBefore && !clip.contextBeforeHint) card.append(make("small",clip.contextBefore));
  card.append(original);
  if (clip.contextStatus === "incomplete") card.append(make("small","这句缺上下文"));
  const hints = [clip.contextBeforeHint && clip.contextBefore,clip.contextAfterHint && clip.contextAfter].filter(Boolean);
  if (hints.length) {
    const contextHint = make("details");
    contextHint.append(make("summary","看邻句提示"),...hints.map(hint=>make("p",hint)));
    card.append(contextHint);
  }
  if (clip.pageTranslation)
    card.append(make("p", translationLabel(clip.pageTranslation.provider) + " · 段落译文　" + clip.pageTranslation.value));
  const editor = make("details");
  editor.append(make("summary", "选择要学的部分"));
  const input = make("input");
  input.value = clip.text;
  input.maxLength = 600;
  let selectingParts = false;
  let chosenParts = [];
  const partsState = make("p");
  const partsToggle = btn("分段选搭配",() => {
    selectingParts = !selectingParts;
    if (selectingParts) original.textContent = clip.context;
    chosenParts = [];
    partsToggle.textContent = selectingParts ? "取消分段选择" : "分段选搭配";
    partsState.textContent = selectingParts ? "在上方原句依次划选搭配的每一部分。" : "";
    if (!selectingParts) { input.value = clip.text; resetTerm(); }
  });
  editor.append(input,partsToggle,partsState);
  card.append(editor);
  const answer = make("p"),
    buttons = make("div"),
    tools = make("div"),
    edit = make("details"),
    secondary = make("div"),
    more = make("details");
  answer.className = "meaning-line";
  buttons.className = "capture-tools";
  more.append(make("summary", "更多选项"));
  const manual = make("textarea");
  manual.placeholder = "填写或改写本句中的意思";
  manual.maxLength = 12000;
  manual.setAttribute("aria-label", manual.placeholder);
  edit.append(make("summary","改释义"),manual);
  const category = make("select");
  for (const k of ["词汇", "表达", "句式"]) {
    const o = make("option", k);
    category.append(o);
  }
  more.append(category,secondary);
  const selection = () => {
    const text = input.value.trim();
    if (selectingParts) {
      if (!text || chosenParts.length < 2) throw Error("请选完至少两处，并确认搭配的原形。");
      return {...clip,text,targetRanges:chosenParts};
    }
    if (!text || !clip.context.includes(text))
      throw Error("请从上方原句选择一个词或表达。");
    return { ...clip, text };
  };
  const query = (route) => requestHere(route, selection());
  function setMeaning(value, from, hit = null) {
    manual.value = value;
    automatic = !!hit?.base;
    defer.hidden = !!value.trim();
    const lines = value.split(/\n|；/).filter(Boolean);
    answer.textContent = (lines[0] || value).slice(0, 170);
    status.textContent = from;
    meaningTools(tools,hit,btn,(sense) => {
      revision++;
      manual.value = answer.textContent = sense;
      manuallyEdited = true;
      automatic = false;
      status.textContent = "已选择此义项。";
      capture.reset();
    });
  }
  const reading = make("input");
  reading.placeholder = "先写下它在这个新语境中的意思";
  reading.setAttribute("aria-label", reading.placeholder);
  reading.maxLength = 500;
  reading.hidden = true;
  function used() {
    reading.hidden = true;
    aided = true;
    remember.hidden = true;
  }
  const reveal = btn("看词义", async () => {
    const v = revision;
    used();
    const hit = await query("meaning");
    if (v !== revision) return;
    if (hit) {
      setMeaning(hit.meaning, hit.from, hit);
      if (hit.senseId) await requestHere("meaning-exposure",{id:hit.senseId,at:Date.now(),translation:hit.meaning});
    }
    else status.textContent = "词典未收录，可看 AI 解释或写下自己的意思。";
  });
  const explain = btn("AI 语境解释", async () => {
    const v = ++revision;
    used();
    status.textContent = "正在解释这句里的用法…";
    const result = await query("explain");
    if (v === revision) {
      manuallyEdited = true;
      setMeaning(result, "AI 语境解释");
    }
  },"ink-tool");
  const translate = btn("整句翻译", async () => {
    const v = revision;
    used();
    const result = await query("translate");
    if (v === revision) {
      answer.textContent = result;
      status.textContent = "AI 整句译文";
      if (input.value === clip.context) {
        manual.value = result;
        defer.hidden = !!result.trim();
      }
    }
  });
  const message = (text) => { status.textContent = text; };
  function askForMeaning(text) {
    edit.open = true;
    manual.focus();
    message(text);
  }
  const changes = make("div");
  const capture = captureActions({
    area: changes, button: btn, send: requestHere, message,
    onSaved: () => {
      keepOpen = false;
      reading.hidden = true;
      remember.hidden = true;
      defer.hidden = true;
    },
    onMissingMeaning: () => askForMeaning("请填写新义项在原句中的意思，再收录。"),
  });
  const save = async ({ independent = false, deferMeaning = false, saveForLater = false } = {}) => {
    keepOpen = true;
    const value = manual.value.trim();
    const ownReading = independent && !reading.hidden ? reading.value.trim() : "";
    if (independent && !reading.hidden && !ownReading) throw Error("请先写下你对当前用法的理解。");
    const selected = selection();
    revision++;
    aided = true;
    await capture.save({
      ...selected,
      reading: ownReading,
      ...captureMeaning(deferMeaning ? "" : value,independent),
      kind: category.value,
      independent,
      meaningShown:!independent && !!value,
      smartMerge:!independent && !deferMeaning,
      lookupMissing:!independent && !deferMeaning && !value && !manuallyEdited,
      automaticMeaning:automatic && !deferMeaning,
      refineAfterCapture:!independent && !deferMeaning && !manuallyEdited,
      ...(saveForLater ? {saveForLater:true} : {}),
    });
  };
  let knownSenses;
  const showReencounters = async () => {
    const selected = selection();
    const senses = knownSenses ?? (await requestHere("probe",selected)).reencounterSenses;
    if (selected.text !== input.value.trim()) return;
    keepOpen = true;
    capture.showEncounters(senses,selected);
  };
  const remember = btn("按上次的意思能读懂", () => knownSenses ? showReencounters() : save({ independent: true }));
  remember.hidden = true;
  const defer = btn("先存原句，稍后补释义", () => save({ deferMeaning: true }));
  buttons.append(
    btn("收录到拾页", save, "primary"),
    btn("听发音", () => readAloud(selection().text), "ink-tool"),
    explain,
  );
  secondary.append(
    reading, remember,
    reveal,
    defer,
    btn("先收藏", () => save({saveForLater:true})),
    ...(clip.type === "web" ? [btn("记录重遇", showReencounters)] : []),
    btn("保存片段文件", () => {
      const selected = selection();
      const previousReading = selected.text === clip.text ? chosen?.reading : "";
      downloadEncounter({ ...selected, meaning: manual.value.trim() || previousReading || "", kind: category.value });
    }),
  );
  const oldContexts = make("div"),
    compare = btn("对照以前收录的原句", async () => {
      const v = revision;
      used();
      const entries = await query("history");
      if (v !== revision) return;
      oldContexts.replaceChildren(
        ...entries.map((e) => make("p", e.context + " · " + e.translation)),
      );
      status.textContent = "这些是先前语境的释义。请自行判断当前用法。";
    });
  compare.hidden = true;
  more.append(translate, compare, oldContexts);
  let replay;
  if (clip.type === "video")
    more.append(
      btn(clip.videoRange ? "回听整句" : "打开到这一处", async () => {
        const current = new URL(clip.url),
          t = parseInt(current.searchParams.get("t") || current.hash.slice(3));
        const media = [...document.querySelectorAll("video")].find(
          (v) => v.getClientRects().length,
        );
        if (!media || !Number.isFinite(t)) throw Error("视频已切换。");
        const now = sourceLink(location.href).split("&t=")[0].split("#t=")[0];
        if (now !== clip.url.split("&t=")[0].split("#t=")[0])
          throw Error("视频已切换。");
        replay?.abort();
        if (clip.videoRange) {
          const {start,end} = clip.videoRange;
          const playback = replay = new AbortController();
          const stop = () => {
            if (media.currentTime < end) return;
            media.pause();
            media.currentTime = end;
            playback.abort();
          };
          media.addEventListener("timeupdate",stop,{signal:playback.signal});
          listeners.signal.addEventListener("abort",() => playback.abort(),{once:true});
          media.currentTime = start;
        } else media.currentTime = t;
        await media.play();
      }),
    );
  card.append(answer, tools, buttons, edit, status, changes, more);
  function resetTerm(delay = 0, skipLookup = false) {
    revision++;
    knownSenses = undefined;
    capture.reset();
    clearTimeout(lookupTimer);
    manual.value = "";
    defer.hidden = false;
    aided = false;
    automatic = manuallyEdited = false;
    answer.textContent = "";
    tools.replaceChildren();
    remember.hidden = true;
    compare.hidden = true;
    reading.hidden = true; reading.value = "";
    remember.textContent = "按上次的意思能读懂";
    oldContexts.replaceChildren();
    status.textContent = "正在查找…";
    const t = input.value.trim();
    if (!selectingParts) highlightTerm(original,clip.context,t);
    category.value = kindFor(t);
    if (t === clip.text && chosen?.meaning) {
      setMeaning(chosen.meaning, chosen.target ? "FluentRead 划词浮窗" : "已保留当前释义。");
      return;
    }
    if (skipLookup) {
      message("可补充释义，也可先存原句。");
      return;
    }
    if (delay) lookupTimer = setTimeout(inspectTerm, delay);
    else inspectTerm();
  }
  function inspectTerm() {
    clearTimeout(lookupTimer);
    lookupTimer = undefined;
    if (!host.isConnected) return;
    const v = revision;
    void loadMeaning(v).catch((error) => {
      if (v === revision && host.isConnected && !aided)
        status.textContent = error.message;
    });
  }
  async function loadMeaning(v) {
    if (aided) return;
    if (clip.pageTranslation) {
      used();
      if (input.value.trim() === clip.context) setMeaning(clip.pageTranslation.value, "核对插件译文后即可收录。");
      if (input.value.trim() === clip.context) return;
      aided = false;
    }
    const state = await query("probe");
    if (v !== revision || aided) return;
    knownSenses = state.reencounterSenses?.length ? state.reencounterSenses : undefined;
    compare.hidden = !state.hasHistory;
    if (knownSenses) {
      status.textContent = "以前收录过这个写法。可记录本次重遇，或按需展开帮助。";
    }
    if (!knownSenses && state.tryNew) {
      reading.hidden = false;
      remember.hidden = false;
      remember.textContent = "记录这次独立理解";
      status.textContent = "你练过这个表达。先根据新原句写出意思；需要时再看词义。";
    }
    if (!knownSenses && state.known && !state.tryNew) {
      remember.hidden = false;
      status.textContent =
        state.step >= 2
          ? "这个表达已隔次记得。试着按这一次的语境理解。"
          : "以前学过相同写法。先回想，意思可能随语境改变。";
    }
    const hit = await query("meaning");
    if (v !== revision || aided) return;
    if (hit) {
      used();
      setMeaning(hit.meaning, hit.from, hit);
      if (hit.senseId) void requestHere("meaning-exposure",{id:hit.senseId,at:Date.now(),translation:hit.meaning}).catch(() => {});
    } else if (!knownSenses && !state.tryNew && !state.known)
      status.textContent = "离线词典未找到，可直接收录或填写释义。";
  }
  input.oninput = () => resetTerm(180);
  manual.oninput = () => {
    revision++;
    manuallyEdited = true;
    automatic = false;
    used();
    capture.reset();
    answer.textContent = manual.value.trim();
    defer.hidden = !!manual.value.trim();
  };
  category.onchange = capture.reset;
  reading.oninput = capture.reset;
  original.onmouseup = () => {
    const s = root.getSelection?.() || getSelection();
    const pick = s?.toString().trim();
    if (pick && clip.context.includes(pick) && pick.length <= 600) {
      if (selectingParts) {
        const range = s.rangeCount && s.getRangeAt(0);
        if (!range || range.startContainer !== original.firstChild || range.endContainer !== original.firstChild) return;
        const raw = range.toString();
        const start = range.startOffset + raw.indexOf(pick), end = start + pick.length;
        if (chosenParts.some(part => start < part.end && end > part.start)) return;
        chosenParts = [...chosenParts,{start,end}].sort((a,b) => a.start-b.start);
        input.value = chosenParts.map(part => clip.context.slice(part.start,part.end)).join(" ");
        partsState.textContent = chosenParts.length >= 2 ? "确认搭配原形后收录。" : "请再划选搭配的下一部分。";
        if (chosenParts.length >= 2) resetTerm();
        return;
      }
      input.value = pick;
      editor.open = true;
      resetTerm();
    }
  };
  if (clip.type === "video") editor.open = true;
  resetTerm(0, !!initialCapture);
  if (chosen?.kind) category.value = chosen.kind;
  if (initialCapture && chosen?.reading) answer.textContent = "本次独立理解 · " + chosen.reading;
  if (initialCapture?.result) capture.showResult(initialCapture.result, initialCapture.payload);
  if (initialCapture?.error) capture.showFailure(
    Error(initialCapture.error),
    initialCapture.payload ? () => capture.save(initialCapture.payload) : save,
  );
}
