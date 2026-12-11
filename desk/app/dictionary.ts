import { hasExpressionTarget } from "../../src/learning/expression.js";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";
import { cleanDictionaryMeaning } from "./meaning-clean.ts";
type Dictionary = {
  entries: Record<string, string>;
  aliases: Record<string, string>;
};
let data: Promise<Dictionary> | undefined;
async function loadDictionary(folder: string) {
  if (!data)
    data = readFile(join(folder, "dictionary.json.gz")).then((bytes) =>
      JSON.parse(gunzipSync(bytes).toString("utf8")),
    );
  let dictionary: Dictionary;
  try {
    dictionary = await data!;
  } catch (error) {
    data = undefined;
    throw new Error("离线词库读取失败，请重新解压完整安装包。", {
      cause: error,
    });
  }
  return dictionary;
}
let definitions: string[] | undefined;
export async function dictionaryMeanings(folder: string) {
  return definitions ??= Object.values((await loadDictionary(folder)).entries);
}

export async function lookup(word: string, folder: string) {
  if (typeof word !== "string" || word.length > 200 || !/^[a-z]+(?:[ ’'-][a-z]+)*$/i.test(word)) return null;
  const normalized = word.toLowerCase().replaceAll("’", "'");
  const dictionary = await loadDictionary(folder);
  const base = Object.hasOwn(dictionary.entries, normalized)
    ? normalized
    : Object.hasOwn(dictionary.aliases, normalized)
      ? dictionary.aliases[normalized]
      : null;
  if (!base) return null;
  const { summary, senses, full } = cleanDictionaryMeaning(dictionary.entries[base]);
  return summary ? { base, meaning: summary, senses, fullMeaning: full } : null;
}

export type BaseFormLookup = (word:string) => Promise<string | undefined>;

export async function hasTargetEvidence(question:{term:string;expected:string}, evidence:string, baseOf?:BaseFormLookup) {
  if (hasExpressionTarget(question,evidence)) return true;
  if (!baseOf) return false;
  const words = [...new Set(evidence.toLowerCase().match(/[a-z]+/g) ?? [])];
  const lemmas = new Map(await Promise.all(words.map(async word => [word,await baseOf(word)] as const)));
  const normalized = evidence.replace(/[a-z]+/gi,word => lemmas.get(word.toLowerCase()) ?? word);
  return hasExpressionTarget(question,normalized);
}
