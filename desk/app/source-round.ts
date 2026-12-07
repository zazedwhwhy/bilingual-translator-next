import { forSource, replaySamples } from "../../src/learning/replay.js";
import { videoId, videoStamp } from "../../src/learning/encounter.js";
import { cloze } from "./model.ts";
import type { Card, ReplayMode } from "./model.ts";

export type SourceItem = {card:Card;videoRange?: {start:number;end:number}; context:string; url:string; translation:string; stamp:string; last:number|null; needsHelp:boolean; mode:ReplayMode};
export type SourceGroup = {key:string; title:string; items:SourceItem[]; recent:number};
export const modeNames = {read:"读懂原意",listen:"听懂原声",spell:"还原用词"};

export function sourceGroups(cards:Card[]) {
  const groups = new Map<string,SourceGroup>();
  for (const card of cards) {
    for (const sample of replaySamples(card)) {
      const u = new URL(sample.url);
      if (videoId(u.href)) u.searchParams.delete("t");
      u.hash = "";
      const key = u.href;
      const group:SourceGroup = groups.get(key) ?? {key,title:sample.title || u.hostname + u.pathname,items:[],recent:0};
      const history = forSource(card,sample);
      const last = history.at(-1);
      const stamp = videoStamp(sample.url);
      const gap = cloze({text:card.text,context:sample.context});
      let mode:ReplayMode = stamp ? "listen" : "read";
      if (last?.result === "help") mode = last.mode;
      else if (last && last.mode !== "spell" && gap) mode = "spell";
      group.items.push({card,videoRange:sample.videoRange,context:sample.context,url:sample.url,translation:sample.translation,stamp,last:last?.at ?? null,needsHelp:last?.result === "help",mode});
      group.recent = Math.max(group.recent,sample.at ?? card.created);
      groups.set(key,group);
    }
  }
  for (const group of groups.values()) group.items.sort((a,b)=>(a.last ?? 0)-(b.last ?? 0));
  return [...groups.values()].sort((a,b)=>b.recent-a.recent);
}
