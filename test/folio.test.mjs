import { test } from "node:test";
import assert from "node:assert/strict";
import { cloze, ranges, termPattern } from "../desk/app/model.ts";
import {
  sourceLink,
  validateEncounter,
  videoStamp,
} from "../src/learning/encounter.js";
import { assist, validateConnection } from "../desk/app/assistant.ts";
import { LearningStore } from "../src/learning/store.js";
import { lookup } from "../desk/app/dictionary.ts";
import { localUsage, priorMeaning } from "../desk/app/meaning.ts";
test("context-sensitive recall distinguishes failed plans from literal movement", () => {
  const old = {
    text: "fell through",
    context: "The proposal fell through.",
    translation: "方案落空",
  };
  assert.equal(
    priorMeaning(old, {
      text: "fell through",
      context: "Then the deal fell through.",
    }),
    "方案落空",
  );
  assert.equal(
    priorMeaning(old, {
      text: "fell through",
      context: "He fell through the ice.",
    }),
    null,
  );
  assert.equal(
    priorMeaning(old, { text: "fell through", context: "It fell through." }),
    null,
  );
  assert.match(
    localUsage("fell through", "He fell through the ice.").meaning,
    /掉/,
  );
  assert.equal(localUsage("toString", "toString"), null);
});
import { fileURLToPath } from "node:url";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desktopStore } from "../desk/app/desktop-store.ts";
test("desktop capture survives restart, deduplicates concurrent saves, and preserves corrupted files", async () => {
  const folder = await mkdtemp(join(tmpdir(), "folio-store-"));
  try {
    const store = desktopStore(folder);
    const data = {
      text: "quiet",
      context: "It is quiet.",
      title: "Post",
      url: "https://example.org/post",
      kind: "词汇",
      translation: "安静",
    };
    const results = await Promise.all([
      store.capture(data),
      store.capture(data),
    ]);
    assert.deepEqual(
      results.map((x) => x.state),
      ["created", "duplicate"],
    );
    assert.equal(
      (await desktopStore(folder).read()).records[0].context,
      data.context,
    );
    const path = join(folder, "learning.json");
    await writeFile(path, "invalid-json");
    await assert.rejects(store.capture(data), SyntaxError);
    assert.equal(await readFile(path, "utf8"), "invalid-json");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
const clip = {
  format: "folio-article-1",
  title: "A walk",
  source: "https://example.org/essay?token=private#loc",
  text: "First line.\n\nSecond line.",
};
const key = {
  provider: "openai",
  model: "fixture-model",
  secret: "fixture-key",
};
test("bundled dictionary supports exact words, inflections and explicit misses offline", async () => {
  const dir = fileURLToPath(new URL("../desk/data/", import.meta.url));
  assert.match((await lookup("shelter", dir)).meaning, /庇护|遮蔽|避难/);
  assert.ok((await lookup("walking", dir)).meaning.length > 1);
  assert.equal(await lookup("unlistedxyz", dir), null);
  assert.equal(await lookup("__proto__", dir), null);
});
function memoryStore(initial = {}) {
  let data = structuredClone(initial);
  return new LearningStore({
    get: async () => structuredClone(data),
    set: async (patch) => {
      data = structuredClone({ ...data, ...patch });
    },
  });
}
test("web and video sources preserve only necessary navigation information", () => {
  assert.equal(videoStamp("https://example.org/lesson#t=63"), "视频 · 1:03");
  assert.equal(
    videoStamp("https://www.youtube.com/watch?v=abcdefgh123&t=21s"),
    "YouTube · 0:21",
  );
  assert.equal(sourceLink(clip.source), "https://example.org/essay");
  assert.equal(
    sourceLink("https://news.ycombinator.com/item?id=234&private=omit"),
    "https://news.ycombinator.com/item?id=234",
  );
  assert.equal(
    sourceLink(
      "https://www.youtube.com/watch?v=abcdefgh123&t=51s&tracking=private",
    ),
    "https://www.youtube.com/watch?v=abcdefgh123&t=51s",
  );
  assert.equal(
    sourceLink("https://example.org/lesson?secret=1#t=12"),
    "https://example.org/lesson#t=12",
  );
  assert.throws(() =>
    validateEncounter({
      text: "fiction",
      context: "original",
      url: "",
      title: "",
    }),
  );
});
test("keep real new contexts distinct from recall and avoid counting a duplicate click", async () => {
  const store = memoryStore(),
    sample = {
      text: "fell through",
      context: "The proposal fell through.",
      title: "Forum",
      url: "https://example.org/forum",
      kind: "表达",
      translation: "计划落空",
    };
  assert.equal((await store.capture(sample)).state, "created");
  assert.equal((await store.capture(sample)).state, "duplicate");
  const second = {
    ...sample,
    context: "The deal fell through.",
    url: "https://www.youtube.com/watch?v=abcdefgh123&t=42s",
    independent: true,
    translation: "",
  };
  assert.equal((await store.capture(second)).state, "encounter");
  assert.equal((await store.capture(second)).state, "duplicate");
  await store.capture({
    ...sample,
    context: "He fell through the ice.",
    translation: "从冰面坠落",
    independent: false,
  });
  const [r] = (await store.read()).records;
  assert.equal(r.translation, "计划落空");
  assert.equal(r.remembered, 0);
  assert.equal(r.encounters.length, 2);
  assert.equal(r.encounters[0].independent, true);
  assert.match(r.encounters[0].url, /t=42s$/);
  assert.equal(r.encounters[1].translation, "从冰面坠落");
  const other = memoryStore();
  await other.import(await store.read());
  assert.deepEqual((await other.read()).records[0].encounters, r.encounters);
});
test("literal and overlapping terms produce source spans, cloze masks repeated answers", () => {
  const s = "On a whim, she used C++ on a whim.";
  assert.deepEqual(
    ranges(s, termPattern(["whim", "on a whim", "C++"])).map((x) =>
      s.slice(x.start, x.end),
    ),
    ["On a whim", "C++", "on a whim"],
  );
  assert.equal(
    cloze({ text: "on a whim", context: s }),
    "______, she used C++ ______.",
  );
  assert.equal(cloze({ text: "rain", context: "The train left." }), "");
});
test("learning cards retain category and source through export/import, reviews fade and restore hints", async () => {
  const db = memoryStore();
  await db.configure({ enabled: true });
  const saved = await db.record({
    text: "on a whim",
    translation: "一时兴起",
    context: "I bought it on a whim.",
    learning: true,
    kind: "表达",
    articleTitle: "The slow way home",
    articleId: "slow-route",
  });
  const tomorrow = 86400000;
  const first = await db.review(saved.id, "remember", 0);
  assert.equal(first.due, tomorrow);
  const second = await db.review(saved.id, "remember", tomorrow);
  assert.equal(second.due, 4 * tomorrow);
  const restored = memoryStore();
  const snapshot = await db.read();
  assert.equal((await restored.import(snapshot)).added, 1);
  assert.equal((await restored.import(snapshot)).added, 0);
  const [entry] = (await restored.read()).records;
  assert.deepEqual(
    [entry.kind, entry.articleId, entry.articleTitle, entry.step],
    ["表达", "slow-route", "The slow way home", 2],
  );
  assert.equal(
    (await restored.review(entry.id, "forget", 4 * tomorrow)).step,
    0,
  );
});
test("corrupt saved library blocks writes instead of resetting existing records", async () => {
  for (const value of [null, false, 0, ""])
    await assert.rejects(
      memoryStore({ englishLearningV1: value }).configure({ enabled: true }),
      /学习库格式不兼容/,
    );
});
test("API paragraph validates response IDs; query transport sends only selected content", async () => {
  const q = { kind: "paragraph", text: "I took the train.", context: "" };
  const response = (content) =>
    Response.json({
      choices: [
        {
          finish_reason: "stop",
          message: { content: JSON.stringify(content) },
        },
      ],
    });
  let calls = 0;
  const fetcher = async (url, spec) => {
    calls++;
    assert.match(url, /^https:\/\/api\.openai\.com\//);
    assert.equal(spec.redirect, "error");
    assert.deepEqual(
      JSON.parse(JSON.parse(spec.body).messages.at(-1).content).items,
      [{ id: "p1", text: q.text }],
    );
    return response({ translations: [{ id: "p1", text: "我坐了火车。" }] });
  };
  assert.equal(await assist(q, key, fetcher), "我坐了火车。");
  assert.equal(calls, 1);
  await assert.rejects(assist(q, null, fetcher), /密钥/);
  assert.equal(calls, 1);
  await assert.rejects(
    assist(q, key, async () =>
      response({ translations: [{ id: "z", text: "错误" }] }),
    ),
    /RESPONSE_FORMAT/,
  );
  await assert.rejects(
    assist(q, key, async () => new Response("", { status: 401 })),
    /AUTH_FAILED/,
  );
  assert.throws(() => validateConnection({ ...key, provider: "unknown" }));
  const bug = Object.assign(new Error("adapter invariant"), {
    code: "LOCAL_INVARIANT",
  });
  await assert.rejects(
    assist(q, key, async () => {
      throw bug;
    }),
    (error) => error === bug,
  );
});
test("contextual explanation retains selection and rejects invented evidence", async () => {
  const q = {
    kind: "expression",
    text: "on a whim",
    context: "I went there on a whim.",
  };
  const send = (evidence) => async (url, spec) => {
    const msg = JSON.parse(spec.body).messages.at(-1);
    assert.deepEqual(JSON.parse(msg.content), {
      selected: q.text,
      source: q.context,
    });
    return Response.json({
      choices: [
        {
          finish_reason: "stop",
          message: {
            content: JSON.stringify({ explanation: "指临时起意。", evidence }),
          },
        },
      ],
    });
  };
  assert.equal(
    await assist(q, { ...key, provider: "deepseek" }, send("on a whim")),
    "指临时起意。",
  );
  await assert.rejects(assist(q, key, send("invented")), /LEARNING_RESPONSE/);
  await assert.rejects(
    assist({ ...q, context: "other" }, key, send("other")),
    /选区无效/,
  );
});
