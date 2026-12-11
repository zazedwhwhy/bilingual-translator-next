void (async () => {
  const active = Symbol.for("folio.selectionBubble");
  if (globalThis[active]) return;
  globalThis[active] = true;
  const {folioSelectionBubbleEnabled} = await chrome.storage.local.get("folioSelectionBubbleEnabled");
  if (!folioSelectionBubbleEnabled) { delete globalThis[active]; return; }
  const {captureWebRange} = await import(chrome.runtime.getURL("src/content/encounter.js"));
  const abort = new AbortController();
  const listening = {capture:true,signal:abort.signal};
  const fluentRead = "fluent-read-selection-translator-container";
  let bubble, timer, update, observedRoot;

  const remove = () => {
    bubble?.remove();
    bubble = undefined;
  };
  const dismiss = () => {
    clearTimeout(timer);
    timer = undefined;
    remove();
  };
  function competingCard() {
    if (document.querySelector('[data-bt-next="folio-help"]')) return true;
    const host = document.getElementById(fluentRead);
    if (!host) return false;
    const root = chrome.dom?.openOrClosedShadowRoot?.(host) || host.shadowRoot;
    const tooltip = root?.querySelector(".fr-translation-tooltip");
    return !!tooltip?.getClientRects().length;
  }
  function offer() {
    timer = undefined;
    remove();
    if (competingCard()) return;
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed || !/[A-Za-z]{2}/.test(selection.toString())) return;
    const range = selection.getRangeAt(0), rect = range.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    let clip;
    try { clip = captureWebRange(range); } catch { return; }
    bubble = document.createElement("div");
    bubble.dataset.folioSelection = "";
    bubble.style.cssText = "all:initial!important;position:fixed!important;z-index:2147483646!important;display:block!important";
    bubble.style.setProperty("left",Math.max(6,Math.min(innerWidth - 96,rect.left)) + "px","important");
    bubble.style.setProperty("top",Math.max(6,rect.top > 42 ? rect.top - 36 : rect.bottom + 6) + "px","important");
    const shadow = bubble.attachShadow({mode:"closed"});
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "＋ 拾页";
    button.setAttribute("aria-label","用拾页查义并收录");
    const css = document.createElement("style");
    css.textContent = `button{font:600 13px/1.4 -apple-system,"Segoe UI","Microsoft YaHei UI",sans-serif;color:#4C2B37;
      background:#FFE5EE;border:1px solid #DFB0C1;border-radius:6px;padding:4px 8px;box-shadow:0 2px 0 #B16A84;cursor:pointer}
      button:hover{background:#FFD8E6}button:focus-visible{outline:2px solid #943651;outline-offset:2px}`;
    button.addEventListener("pointerdown",event => event.preventDefault());
    button.addEventListener("click",async event => {
      if (!event.isTrusted) return;
      const target = {getBoundingClientRect:() => rect};
      remove();
      if (competingCard()) return;
      try { await (await import(chrome.runtime.getURL("overlay.js"))).openOverlay({clip,target}); }
      catch (error) { console.error(error); }
    });
    shadow.append(css,button);
    document.documentElement.append(bubble);
    observeFluentRead();
  }
  function queue() {
    clearTimeout(timer);
    timer = setTimeout(offer,180);
  }
  function checkCompetitor() {
    if (!bubble || update) return;
    update = requestAnimationFrame(() => {
      update = undefined;
      if (competingCard()) remove();
    });
  }
  document.addEventListener("pointerup",event => {
    if (!event.composedPath().includes(bubble)) queue();
  },listening);
  document.addEventListener("selectionchange",dismiss,listening);
  document.addEventListener("keydown",event => {
    if (event.key === "Escape") dismiss();
  },listening);
  document.addEventListener("keyup",event => {
    if (event.shiftKey && /^(Arrow|Home|End)/.test(event.key)) queue();
  },listening);
  window.addEventListener("scroll",dismiss,listening);
  const watch = new MutationObserver(() => {
    if (!bubble) return;
    observeFluentRead();
    checkCompetitor();
  });
  const fluentWatch = new MutationObserver(checkCompetitor);
  function observeFluentRead() {
    const host = document.getElementById(fluentRead);
    const root = host && (chrome.dom?.openOrClosedShadowRoot?.(host) || host.shadowRoot);
    if (root === observedRoot) return;
    observedRoot = root;
    fluentWatch.disconnect();
    if (root) fluentWatch.observe(root,{childList:true,subtree:true,attributes:true});
  }
  watch.observe(document.documentElement,{childList:true,subtree:true});
  chrome.storage.onChanged.addListener(function changed(changes, area) {
    if (area !== "local" || changes.folioSelectionBubbleEnabled?.newValue !== false) return;
    abort.abort();
    watch.disconnect();
    fluentWatch.disconnect();
    if (update) cancelAnimationFrame(update);
    dismiss();
    chrome.storage.onChanged.removeListener(changed);
    delete globalThis[active];
  });
})().catch(console.error);
