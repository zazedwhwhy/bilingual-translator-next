import type { Card } from "./model.ts";

export const levels = [
  ["A1", "刚起步，靠熟词认意思"], ["A2", "能读懂简单日常短句"],
  ["B1", "能看懂熟悉话题的大意"], ["B2", "能跟上新闻和较长的论述"],
  ["C1", "能处理复杂表达和隐含意思"], ["C2", "想打磨语气与细微差别"],
] as const;

export function deck(card: Pick<Card, "text" | "kind">) {
  if (card.kind) return card.kind === "词汇" ? "words" : "patterns";
  return /\s/.test(card.text.trim()) ? "patterns" : "words";
}
export function milestones(cards: Card[]) {
  return [
    ["在生活里遇见", cards.length, "从自己看的网页、字幕和提示里收录"],
    ["在原句里想起", cards.filter(c => c.remembered > 0).length, "翻卡后至少一次自评记得"],
    ["隔次还能想起", cards.filter(c => c.step >= 2).length, "连续两轮到期复习自评记得"],
    ["换个语境也读懂", cards.filter(c => c.encounters?.some(e => e.independent)).length, "曾在新的原句中记录独立理解"],
    ["用到自己的生活", cards.filter(c => c.memo?.sentence?.trim()).length, "为这个表达保存过自己的例句"],
  ] as const;
}
// Modern English word formation. Only exact, curated headwords receive a hint.
export function wordParts(term: string) {
  const entries = new Map([
    ["reusable", "reuse + -able → 可以重复使用的。同族：use、reuse、reusable。"],
    ["renewable", "renew + -able → 可以更新或再生的。同族：renew、renewal、renewable。"],
    ["unhelpful", "un- + helpful → 没有帮助的。help + -ful 先构成 helpful。"],
    ["careless", "care + -less → 疏忽的。比较 careful 与 careless。"],
    ["rewrite", "re- + write → 重写。同样的 re- 也出现在 reread。"],
    ["unemployment", "un- + employment → 失业。相关词：employ、employment、unemployed。"],
    ["preview", "pre- + view → 预览。比较 preview 与 review。"],
    ["biography", "bio-（生命）与 -graphy（书写、记录）在此组成“传记”。比较 autobiography。"],
  ]);
  return entries.get(term.toLowerCase().trim());
}

export function sketchPad(saved: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 120;
  canvas.className = "sketch";
  canvas.setAttribute("aria-label", "用鼠标或触控笔画下联想图，也可在下方输入文字");
  const ctx = canvas.getContext("2d")!;
  let strokes = saved ? saved.split("|").map(s => s.split(" ")) : [];
  let active: number | undefined;
  function paint() {
    ctx.clearRect(0, 0, 320, 120);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
    for (const stroke of strokes) {
      ctx.beginPath();
      for (const [i, p] of stroke.entries()) {
        const [x,y] = p.split(",").map(Number);
        if (!i) ctx.moveTo(x - .3, y);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  const point = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const coord = (v: number, max: number) => Math.round(Math.max(0, Math.min(max, v)));
    return coord((e.clientX - rect.left) / rect.width * 320, 320) + "," + coord((e.clientY - rect.top) / rect.height * 120, 120);
  };
  canvas.onpointerdown = e => {
    if (active !== undefined || e.button !== 0) return;
    active = e.pointerId;
    canvas.setPointerCapture(active);
    strokes.push([point(e)]);
    paint();
  };
  canvas.onpointermove = e => {
    if (active !== e.pointerId) return;
    const p = point(e), line = strokes.at(-1)!;
    if (p !== line.at(-1)) { line.push(p); paint(); }
  };
  canvas.onlostpointercapture = () => { active = undefined; };
  paint();
  return { canvas, value: () => strokes.map(s => s.join(" ")).join("|"), clear: () => { strokes = []; paint(); } };
}
