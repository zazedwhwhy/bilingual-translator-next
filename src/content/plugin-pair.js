import { sourceLink } from "../learning/encounter.js";

const outputs = {
  next: ".bt-next-result[data-bt-next]:not(.bt-next-error)",
  fluentread: 'span.fluent-read-bilingual-content[data-fr-translation-owned="true"]',
};
const artifacts = '[data-bt-next],[data-fr-translation-owned="true"]';
const privateFields = "input,textarea,select,form,[contenteditable]:not([contenteditable=false])";
const pending = '.bt-next-error,.fluent-read-loading[data-fr-translation-owned],.fluent-read-retry-wrapper[data-fr-translation-owned]';
const normalize = (s) => s.replace(/\s+/g, " ").trim();
const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";

export function sourceText(host) {
  const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const parts = [];
  for (let node; (node = walk.nextNode()); ) {
    const isBreak = node.nodeName === "BR";
    if (!isBreak && node.nodeType !== 3) continue;
    const parent = isBreak ? node : node.parentElement;
    if (parent.closest(artifacts + ",script,style,template,[hidden],[aria-hidden=true]") || !visible(parent)) continue;
    parts.push(isBreak ? " " : node.data);
  }
  return normalize(parts.join(""));
}

// Both renderers attach a successful bilingual result directly to its own source unit.
export function capturePluginPair(provider) {
  const output = outputs[provider];
  if (!Object.hasOwn(outputs, provider)) throw Error("未知译文来源，请重新选择。");
  const sel = getSelection();
  if (!sel?.rangeCount || sel.isCollapsed)
    throw Error("请在插件已翻译的双语段落中划选原文或译文，再读取。");
  const range = sel.getRangeAt(0);
  const element = (n) => n.nodeType === 1 ? n : n.parentElement;
  const start = element(range.startContainer), end = element(range.endContainer);
  const unit = (node) => node?.closest(":has(> " + output + ")");
  const host = unit(start);
  if (!host || host !== unit(end) || host.matches("html,body") ||
      host.closest(privateFields) || host.querySelector(privateFields))
    throw Error("这个选区没有对应的双语段落。请核对翻译来源，在同一段原文或译文中重新划选。");
  const targets = host.querySelectorAll(output);
  if (targets.length !== 1 || host.matches('[data-fr-translation-failed="true"]') || host.querySelector(pending))
    throw Error("本段译文尚未就绪或对应关系不明确。请在翻译完成后重新划选。");
  const target = targets[0];
  const inside = target.contains(start);
  if (inside !== target.contains(end) || (!inside && range.intersectsNode(target)) ||
      (!inside && (start.closest(artifacts) || end.closest(artifacts))) || !visible(host) || !visible(target))
    throw Error("请只划选可见的原文或译文。");
  const context = sourceText(host);
  const value = normalize(target.innerText);
  if (!context || !value || context.length > 2000 || value.length > 12000)
    throw Error("原文或译文为空或过长，请在桌面手动摘录需要的部分。");
  const text = inside ? context : normalize(sel.toString());
  if (!text || text.length > 600 || !context.includes(text))
    throw Error("请在原文中划选不超过 600 字符的学习片段。");
  return { text, context, pageTranslation: { provider, value },
    type: "web", title: document.title.trim().slice(0, 500), url: sourceLink(location.href) };
}
