import { captureWebRange, captureXPostWord } from "./src/content/encounter.js";
import { editingFields } from "./src/content/learning-context.js";
import { downloadEncounter } from "./src/ui/folio-export.js";
import { kindFor, requestHere } from "./here.js";
import { captureActions, captureMeaning } from "./capture.js";

const hostId = "fluent-read-selection-translator-container";
let currentCard;
let boundRange;
const normalized = (text) => text.trim().replace(/\s+/g, " ");
const originalText = (card) => normalized(visibleText(card, ".fr-word-heading h3, .fr-original-text pre"));

function currentRange() {
  const selection = getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const element = node.nodeType === 1 ? node : node.parentElement;
  return element?.getRootNode() === document &&
    !element.closest(`#${hostId},[data-bt-next],${editingFields}`)
    ? range : null;
}

function visibleText(card, selector) {
  for (const node of card.querySelectorAll(selector)) {
    const text = node.textContent.trim();
    if (text && node.getClientRects().length && getComputedStyle(node).visibility === "visible") return text;
  }
  return "";
}

function readCard(card, saved) {
  const original = originalText(card);
  const live = currentRange();
  const savedRange = saved?.url === location.href ? saved.range : null;
  const range = original
    ? [live, savedRange].find((item) => item && normalized(item.toString()) === original)
    : live && savedRange && !sameRange(live, savedRange) ? null : savedRange || live;
  let clip, captureError;
  if (range) {
    try { clip = captureWebRange(range); }
    catch (error) { captureError = error; }
  }
  if (!clip && original) clip = captureXPostWord(original);
  if (!clip) throw captureError ?? Error("请重新划选原文，再从当前译文浮窗收录。");
  return { target: card, clip, meaning:cardMeaning(card,clip.text) };
}

function cardMeaning(card, original) {
  const candidates = [".fr-word-translation pre", ".fr-translation-result pre", ".fr-word-definition-zh", ".fr-word-definition-en"];
  return candidates.map((selector) => visibleText(card, selector))
    .find((text) => text && text.length <= 12000 && normalized(text).toLowerCase() !== normalized(original).toLowerCase());
}

function sameRange(a, b) {
  return a.startContainer === b.startContainer && a.startOffset === b.startOffset &&
    a.endContainer === b.endContainer && a.endOffset === b.endOffset;
}

function fluentReadRoot(host = document.getElementById(hostId)) {
  return host && chrome.dom?.openOrClosedShadowRoot(host);
}

const pinkUiFont = '-apple-system, BlinkMacSystemFont, "SF Pro Rounded", "PingFang SC", "Hiragino Sans GB", "Segoe UI", "Microsoft YaHei UI", sans-serif';
const popupSelector = ".fr-translation-tooltip:not(.fr-reading-tooltip)";

export function fluentReadSelection() {
  const card = fluentReadRoot()?.querySelector(popupSelector);
  if (!card?.getClientRects().length) return;
  try {
    return readCard(card, card === currentCard ? boundRange : null);
  } catch {
    // The shortcut can still read the ordinary bilingual paragraph through its existing adapter.
    return;
  }
}

export function watchFluentRead() {
  let root;
  let selection;
  const cardObserver = new MutationObserver(syncCard);
  const bodyObserver = new MutationObserver(connect);
  const selectionEvents = ["selectionchange", "pointerup", "mouseup", "keyup"];

  function connect() {
    const next = fluentReadRoot();
    if (next !== root) {
      cardObserver.disconnect();
      root = next;
      if (root) cardObserver.observe(root, { childList: true, characterData: true, subtree: true });
    }
    syncCard();
  }

  function syncCard() {
    const card = root?.querySelector(popupSelector);
    const live = currentRange();
    if (live) selection = {range: live.cloneRange(), url: location.href};
    if (card !== currentCard) {
      currentCard = card;
      boundRange = card ? selection : null;
    }
    // FluentRead can reuse the card or render it before selectionchange is dispatched.
    if (card && selection?.url === location.href && normalized(selection.range.toString()) === originalText(card))
      boundRange = selection;
    const toolbar = card?.querySelector(".fr-tooltip-actions");
    if (!toolbar || toolbar.querySelector("[data-folio-save]")) return;
    const button = document.createElement("button");
    const status = document.createElement("span");
    const controls = document.createElement("div");
    const alternatives = document.createElement("div");
    const stampStates = document.createElement("style");
    stampStates.textContent = `
      [data-folio-save]:enabled:hover { --folio-stamp-fill: #BE496E; }
      [data-folio-save]:enabled:active { --folio-stamp-depth: 1px; }
      @media (prefers-contrast: more) { [data-folio-save] { --folio-stamp-fill: #BE496E; } }
    `;
    let selected;
    button.type = "button";
    button.setAttribute("data-folio-save", "");
    button.textContent = "收录到拾页";
    const paperButton = `
      cursor:pointer; white-space:nowrap; font:600 12px/1.5 ${pinkUiFont};
      border-radius:6px; padding:4px 8px; text-shadow:none;
    `;
    const paperTag = paperButton + "color:#4C2B37; background:#FFF9FB; border:1px solid #DFB0C1; box-shadow:0 1.5px 0 #E6BCCB;";
    button.style.cssText = paperButton + `
      color:#fff; background:var(--folio-stamp-fill,#D1587E); border:1px solid transparent;
      box-shadow:0 var(--folio-stamp-depth,2px) 0 #9E3858;
    `;
    status.setAttribute("role", "status");
    status.style.cssText = `display:block;margin:0 8px;font:12px/1.5 ${pinkUiFont};color:inherit`;
    status.dataset.folioSaveStatus = "";
    controls.dataset.folioSaveActions = "";
    controls.style.cssText = "margin:0 8px;font-size:12px;color:inherit";
    alternatives.dataset.folioSaveAlternatives = "";
    alternatives.style.cssText = controls.style.cssText;
    toolbar.insertBefore(button, toolbar.querySelector(".fr-close-btn"));
    toolbar.parentElement.after(status, controls, alternatives, stampStates);
    const message = (text) => { status.textContent = text; };
    function stillShowing(clip) {
      const original = originalText(card).toLowerCase().replaceAll("’", "'");
      const term = normalized(clip.text).toLowerCase().replaceAll("’", "'");
      return card === currentCard && clip === selected?.clip && selected.url === location.href &&
        (!original || original === term);
    }
    function inlineButton(label, run) {
      const item = document.createElement("button");
      item.type = "button";
      item.textContent = label;
      item.style.cssText = paperTag;
      const clip = selected?.clip;
      item.addEventListener("pointerdown", (event) => event.preventDefault());
      item.addEventListener("click", async (event) => {
        if (!event.isTrusted || item.disabled) return;
        if (!clip || !stillShowing(clip)) {
          capture.reset();
          message("当前词条已变化，请重新点「收录到拾页」。");
          return;
        }
        item.disabled = true;
        try { await run(); }
        catch (error) { message(`尚未确认收录。${error.message}`); }
        finally { item.disabled = false; }
      });
      return item;
    }
    function offerDownload(payload) {
      controls.append(inlineButton("保存片段文件", () => {
        const { translation, deferMeaning, senseId, ...source } = payload;
        downloadEncounter({ ...source, meaning: translation || "" });
      }));
    }
    const capture = captureActions({area:controls, button:inlineButton, send:requestHere, message,
      onEdit:async (result,payload) => {
        const {openOverlay} = await import("./overlay.js");
        await openOverlay({target:card,clip:selected.clip,meaning:payload.translation,
          edit:{id:result.id,pending:result.state === "pending",savedForLater:result.savedForLater === true}});
      },
      onFailure:(_error, payload) => offerDownload(payload)});
    async function collect(saveForLater = false) {
      capture.reset();
      const { clip, meaning } = readCard(card, boundRange);
      selected = {clip, url:location.href};
      const payload = { ...clip, kind:kindFor(clip.text) };
      message("正在收录…");
      let localMeaning;
      if (!meaning) {
        // A failed optional lookup leaves the original eligible for pending capture.
        try { localMeaning = (await requestHere("meaning", clip))?.meaning; } catch { /* Keep the original. */ }
      }
      if (!stillShowing(clip)) return;
      const visibleMeaning = cardMeaning(card,clip.text) || meaning;
      await capture.save({...payload,...captureMeaning(visibleMeaning || localMeaning),
        meaningShown:!!visibleMeaning,...(saveForLater ? {saveForLater:true} : {})});
    }
    function bind(item,run) {
      item.addEventListener("pointerdown", (event) => event.preventDefault());
      item.addEventListener("click", async (event) => {
        if (!event.isTrusted || item.disabled) return;
        item.disabled = true;
        try { await run(); }
        catch (error) { message(`尚未确认本次操作。${error.message}`); }
        finally { item.disabled = false; }
      });
    }
    function extra(label,run) {
      const item = document.createElement("button");
      item.type = "button";
      item.textContent = label;
      item.style.cssText = paperTag;
      bind(item,run);
      return item;
    }
    bind(button,() => collect());
    alternatives.append(extra("先收藏",() => collect(true)),extra("记录重遇",async () => {
      capture.reset();
      const {clip} = readCard(card,boundRange);
      selected = {clip,url:location.href};
      const {reencounterSenses} = await requestHere("probe",clip);
      if (stillShowing(clip)) capture.showEncounters(reencounterSenses,clip);
    }));
  }

  for (const event of selectionEvents) document.addEventListener(event, connect, true);
  bodyObserver.observe(document.body, { childList: true });
  connect();
  return () => {
    for (const event of selectionEvents) document.removeEventListener(event, connect, true);
    bodyObserver.disconnect();
    cardObserver.disconnect();
    root?.querySelectorAll("[data-folio-save], [data-folio-save-status], [data-folio-save-actions], [data-folio-save-alternatives]").forEach((node) => node.remove());
    currentCard = undefined;
    boundRange = undefined;
  };
}
