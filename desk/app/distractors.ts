import { meaningKey } from "../../src/learning/recognition.js";
import { cleanDictionaryMeaning } from "./meaning-clean.ts";

type MeaningCard = {id:string; text:string; translation:string; pendingMeaning?:boolean; acceptedMeanings?:{text:string}[]};
const reserve = ["面粉","山谷","灯笼","降温","布料","退款","轻轻地","白昼","提醒","袖口","积雪","摇摆"];

export function reviewGloss(value: string) {
  return cleanDictionaryMeaning(value).summary || value.trim();
}

function glossKeys(value: string) {
  return [value, ...value.split(/[,，、;；\r\n]/u)].map(meaningKey).filter(Boolean);
}

export function buildMeaningChoices(card: MeaningCard, reference: string, records: readonly MeaningCard[],
  dictionaryEntries: readonly string[] | Readonly<Record<string,string>>, random = Math.random) {
  const correct = reviewGloss(reference);
  const used = [reference, correct, ...(card.acceptedMeanings || []).map(entry => entry.text)].flatMap(glossKeys);
  const choices = [correct];
  const conflicts = (keys: string[]) => keys.some(key => used.some(other => key.includes(other) || other.includes(key)));
  function add(raw: string, equivalents: string[] = []) {
    if (choices.length === 4) return;
    const label = reviewGloss(raw);
    const keys = [label, raw, ...equivalents].flatMap(glossKeys);
    if (!label || !keys.length || conflicts(keys)) return;
    choices.push(label);
    used.push(...keys);
  }
  for (const entry of records) {
    if (entry.id === card.id || entry.pendingMeaning) continue;
    add(entry.translation,entry.acceptedMeanings?.map(item => item.text));
    if (choices.length === 4) break;
  }
  if (choices.length < 4) {
    const entries = Array.isArray(dictionaryEntries) ? dictionaryEntries : Object.values(dictionaryEntries);
    const start = Math.floor(random() * entries.length);
    for (let i = 0; i < entries.length && choices.length < 4; i++) add(entries[(start + i) % entries.length]);
  }
  for (const value of reserve) add(value);
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [choices[i],choices[j]] = [choices[j],choices[i]];
  }
  return choices;
}
