import type { Card } from "./model.ts";
import { videoStamp } from "../../src/learning/encounter.js";

export type Challenge = "order" | "listen" | "respond";
export const challenges = {
  order: { name: "原句拼块", prompt: "把打乱的词块拼回你读过的句子。", empty: "收录一条含 4 至 24 个英文词的原句即可练习。" },
  listen: { name: "原声听写", prompt: "回到收藏时的视频位置，听一句，写下你听到的英文。", empty: "从正在播放的视频收录一句带时间点的英文字幕即可练习。" },
  respond: { name: "接一句英语", prompt: "针对读过的内容提一个问题、表达看法，或说说自己的经历。", empty: "先从网页或视频中收录一张带英文原句的卡片。" },
} as const;

export interface Material {
  card: Card;
  source: string;
  url: string;
  line: string;
  cue: string;
  stamp: string;
}
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const English = /[a-z]/i;

export function materials(cards: Card[], mode: Challenge): Material[] {
  const list: Material[] = [];
  const seen = new Set<string>();
  for (const card of cards) {
    if (!card.learning) continue;
    const first = { context: card.context, url: card.url, title: card.articleTitle, translation: card.translation };
    // A written response belongs to the card's original excerpt.
    const samples = mode === "respond" ? [first] : [first, ...(card.encounters || [])];
    for (const sample of samples) {
      const context = sample.context.trim();
      if (!context || !English.test(context)) continue;
      const stamp = sample.url ? videoStamp(sample.url) : "";
      let line = context;
      if (mode === "listen" && !stamp) continue;
      if (mode === "order") {
        const sentence = Array.from(sentences.segment(context)).find(s => s.segment.toLowerCase().includes(card.text.toLowerCase()));
        if (!sentence) continue;
        line = sentence.segment.trim();
        const words = line.split(/\s+/);
        if (words.length < 4 || words.length > 24 || new Set(words).size < 2) continue;
      }
      const key = mode === "respond" ? card.id : JSON.stringify([sample.url, line]);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({card, line, stamp, source: sample.title || (sample.url ? new URL(sample.url).hostname : "我的摘录"),
        url: sample.url, cue: sample.translation});
    }
  }
  return list;
}
export function shuffle<T>(input: readonly T[]): T[] {
  const out = [...input];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
export function chunks(line: string): string[] {
  const words = line.split(/\s+/);
  const size = Math.ceil(words.length / 8);
  const pieces: string[] = [];
  for (let i = 0; i < words.length; i += size) pieces.push(words.slice(i, i + size).join(" "));
  return pieces;
}
export function compareDictation(attempt: string, original: string): string {
  const tokens = (text: string) => text.toLowerCase().normalize("NFKC")
    .replace(/[’‘']/g, "").match(/[\p{L}\p{N}]+/gu) || [];
  const given = tokens(attempt), actual = tokens(original);
  let i = 0;
  while (i < given.length && i < actual.length && given[i] === actual[i]) i++;
  if (i === given.length && i === actual.length) return "与你收藏的字幕一致。";
  if (i === actual.length) return "字幕内容已写全。再检查末尾多出的词。";
  return "从第 " + (i + 1) + " 个词开始与字幕不同，可以回听这一处。";
}
