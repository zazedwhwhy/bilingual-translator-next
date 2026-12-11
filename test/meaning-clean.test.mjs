import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanDictionaryMeaning } from "../desk/app/meaning-clean.ts";

test("ECDICT presents a short gloss and preserves the original dictionary entry", () => {
  const full = "n. 海港, 港口; 港口\nvt. 庇护, 怀有; 怀有\nvi. 藏匿";
  assert.deepEqual(cleanDictionaryMeaning(full), {
    summary: "海港，港口",
    senses: ["n. 海港，港口", "vt. 庇护，怀有", "vi. 藏匿"],
    full,
  });
});

test("empty entries stay empty and subject labels do not enter the summary", () => {
  assert.deepEqual(cleanDictionaryMeaning(" \n "), {summary:"", senses:[], full:" \n "});
  assert.deepEqual(cleanDictionaryMeaning("a. [医] （旧）常见的"), {
    summary:"常见的", senses:["adj. 常见的"], full:"a. [医] （旧）常见的",
  });
});

test("distinct senses can share a part of speech", () => {
  const result = cleanDictionaryMeaning("n. 银行，金融机构；河岸，堤岸；银行\nn. 河岸");
  assert.equal(result.summary,"银行，金融机构");
  assert.deepEqual(result.senses,["n. 银行，金融机构","n. 河岸，堤岸"]);
});

test("a dictionary entry with many glosses keeps the summary and chip list short", () => {
  const result = cleanDictionaryMeaning("n. " + "这是一条特别长的用于检查截断边界的离线词典中文释义".repeat(2) +
    "; vt. 使用；vi. 收录；adj. 快速的；adv. 立刻；prep. 关于；pron. 他");
  assert.ok(result.summary.length <= 26);
  assert.match(result.summary,/…$/);
  assert.equal(result.senses.length, 6);
});
