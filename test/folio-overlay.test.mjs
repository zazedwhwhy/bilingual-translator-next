import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { LearningStore } from "../src/learning/store.js";
import browserManifest from "../desk/browser/manifest.json" with { type: "json" };

async function browserScript(script, globals, mockPreview = false) {
  const bundled = await build({
    entryPoints: [fileURLToPath(new URL(`../desk/browser/${script}.js`, import.meta.url))],
    bundle: true, format: script === "popup" ? "esm" : "iife", globalName: "browserScript", write: false,
    plugins: [{
      name: "browser-companion-layout",
      setup(builder) {
        if (mockPreview) {
          builder.onResolve({filter:/^\.\/overlay\.js$/},()=>({path:"preview",namespace:"fixture"}));
          builder.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:"export const openOverlay = globalThis.openPreview"}));
        }
        builder.onResolve({ filter: /^\.\/src\// }, ({ path }) => ({
          path: fileURLToPath(new URL(`../${path.slice(2)}`, import.meta.url)),
        }));
      },
    }],
  });
  const code = bundled.outputFiles[0].text;
  return runInNewContext(script === "popup" ? `(async () => {${code}\n})()` : code + "\nbrowserScript;", { crypto, ...globals });
}

async function page({ sendMessage, source = () => "folio" }) {
  let cardRoot;
  let download;
  let file;
  const listeners = new Map();
  class Element {
    constructor(tag) { this.tag = tag; }
    children = [];
    isConnected = true;
    style = { setProperty() {} };
    append(...nodes) { this.children.push(...nodes); }
    attachShadow() { return (cardRoot = new Element("shadow")); }
    focus() { this.focused = true; }
    remove() { this.isConnected = false; }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute() {}
    click() { if (this.tag === "a") download = this.download; }
    getBoundingClientRect() { return { left: 20, top: 20, bottom: 40 }; }
  }
  function find(node, matches) {
    if (matches(node)) return node;
    for (const child of node.children) {
      const found = find(child, matches);
      if (found) return found;
    }
  }

  const document = {
    createElement: (tag) => new Element(tag),
    createTextNode: (textContent) => Object.assign(new Element("#text"),{textContent}),
    documentElement: new Element("html"),
    addEventListener(type, callback) { listeners.set(type, callback); },
    removeEventListener(type) { listeners.delete(type); },
  };
  const overlay = await browserScript("overlay", {
    document, window: { addEventListener() {}, removeEventListener() {} }, getSelection: () => null,
    innerWidth: 1024, innerHeight: 768, AbortController, Blob,
    URL: class extends URL {
      static createObjectURL(blob) { file = blob; return "blob:snippet"; }
      static revokeObjectURL() {}
    },
    setTimeout: (...args) => setTimeout(...args).unref(), clearTimeout,
    chrome: {
      storage: { local: { get: async () => ({ folioSource: source() }) } },
      runtime: { sendMessage },
    },
  });
  return {
    open: (chosen) => overlay.openOverlay({ target: new Element("p"), ...chosen }),
    find: (matches) => find(cardRoot, matches),
    button: (label) => find(cardRoot, (el) => el.tag === "button" && el.textContent === label),
    status: () => find(cardRoot, (el) => el.className === "flag").textContent,
    outside: () => listeners.get("pointerdown")?.({ composedPath: () => [] }),
    isOpen: () => document.documentElement.children.at(-1).isConnected,
    download: async () => ({ name: download, content: JSON.parse(await file.text()) }),
  };
}

async function fluentReadFixture(url = "https://example.test/article", {meaning = true, send} = {}) {
  let browserSelection = null, popup, host, versionRoot, receipt, controls, save;
  const posts = [], previews = [];
  const observers = new Map(), listeners = new Map(), messages = [];
  class Element {
    nodeType = 1;
    isConnected = true;
    dataset = {};
    style = {};
    children = [];
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    closest(selectors) { return selectors.includes("blockquote") ? this : null; }
    querySelector() { return null; }
    getAttribute() { return null; }
    getRootNode() { return document; }
    getClientRects() { return [{}]; }
    setAttribute() {}
    addEventListener(event,callback) { this[event] = callback; }
  }
  const document = {
    body: new Element(), title:"Sample", createElement:()=>new Element(),
    getElementById:()=>host,
    querySelectorAll:selector=>selector === "article time" ? posts : [],
    createTreeWalker(block) {let node = block.source; return {nextNode() {const out = node; node = null; return out;}};},
    addEventListener(name,callback) {listeners.set(name,callback);}, removeEventListener(name) {listeners.delete(name);},
  };
  const api = await browserScript("fluentread-card",{
    Element, document, NodeFilter:{SHOW_TEXT:4,SHOW_ELEMENT:1}, location:{href:url}, URL, URLSearchParams,
    getComputedStyle:()=>({visibility:"visible"}),
    openPreview:chosen => previews.push(chosen),
    getSelection:()=>browserSelection && {rangeCount:1,isCollapsed:false,getRangeAt:()=>browserSelection},
    MutationObserver:class {
      constructor(callback) {this.callback = callback;}
      observe(target) {observers.set(target,this.callback);}
      disconnect() {}
    },
    chrome:{dom:{openOrClosedShadowRoot:()=>versionRoot},runtime:{async sendMessage(message) {
      messages.push(message);
      if (send) return send(message);
      return message.route === "save" ? {result:{state:"created",id:"word-1"}} : {result:meaning ? {meaning:"后果"} : null};
    }}},
  },true);
  const source = (text,term,editable = null) => {
    const block = Object.assign(new Element(),{ownerDocument:document,contains:node=>node===block});
    block.getAttribute = name => name === "contenteditable" ? editable : null;
    block.closest = selector => {
      if (selector.includes("blockquote")) return block;
      const includesReadOnly = !selector.includes(':not([contenteditable="false" i])');
      return selector.includes("[contenteditable]") && editable !== null &&
        (editable !== "false" || includesReadOnly) ? block : null;
    };
    const node = {nodeType:3,parentElement:block,textContent:text};
    block.source = node;
    const start = text.indexOf(term);
    const range = (from,to) => ({startContainer:node,endContainer:node,commonAncestorContainer:node,
      startOffset:from,endOffset:to,toString() {return text.slice(this.startOffset,this.endOffset);},
      cloneRange() {return range(this.startOffset,this.endOffset);},
      selectNodeContents() {this.startOffset=0;this.endOffset=text.length;},setEnd(_,offset) {this.endOffset=offset;}});
    return range(start,start+term.length);
  };
  const stop = api.watchFluentRead();
  return {stop,messages,previews,source, read:()=>api.fluentReadSelection(),
    addArticle(href,...paragraphs) {
      const view = new Element();
      const body = new Element();
      const post = new Element();
      const blocks = paragraphs.map(text => {
        const block = new Element();
        block.source = {nodeType:3,parentElement:block,data:text};
        block.closest = selector => selector === 'article[data-testid="twitterArticleReadView"]' ? view : null;
        return block;
      });
      view.closest = selector => selector === 'article[data-testid="tweet"]' ? post : null;
      view.querySelectorAll = selector => selector === '[data-testid="longformRichTextComponent"][contenteditable="false"]' ? [body] : [];
      body.closest = selector => selector === 'article[data-testid="twitterArticleReadView"]' ? view : null;
      body.querySelectorAll = selector => selector === '[data-block="true"]' ? blocks : [];
      post.querySelectorAll = selector => selector === 'article[data-testid="twitterArticleReadView"]' ? [view] : [];
      posts.push({closest:selector=>selector === 'article[data-testid="tweet"]' ? post :
        selector === "article" ? view : {href}});
    },
    addPost(href,text) {
      const block = new Element();
      const article = {querySelectorAll:selector=>selector === '[data-testid="tweetText"]' ? [block] : []};
      block.ownerDocument = document;
      block.closest = selector=>selector === "article" ? article : null;
      block.source = {nodeType:3,parentElement:block,data:text};
      posts.push({closest:selector=>selector.startsWith("article") ? article : {href}});
    },
    select(range) {browserSelection=range;},
    event(name) {listeners.get(name)?.();},
    open(term) {
      let displayedTerm = term;
      const toolbar = {querySelector:selector=>selector === "[data-folio-save]" && save ? save : null,
        insertBefore(element) {save=element;},parentElement:{after(status, choices) {receipt=status;controls=choices;}}};
      popup = Object.assign(new Element(),{querySelector:()=>toolbar,querySelectorAll(selector) {
        const text = selector.includes(".fr-word-heading") ? displayedTerm : !meaning ? "" :
          selector === ".fr-word-translation pre" ? "影响" : selector === ".fr-word-definition-zh" ? "后果" : "";
        return text ? [Object.assign(new Element(),{textContent:text})] : [];
      }});
      host = new Element(); versionRoot = {querySelector:()=>popup,querySelectorAll:()=>[]};
      observers.get(document.body)();
      return (nextTerm) => {displayedTerm = nextTerm; observers.get(versionRoot)();};
    },
    async save() {await save.click({isTrusted:true}); return receipt.textContent;},
    async choose(label) {
      const find = node => node.textContent === label ? node : node.children.map(find).find(Boolean);
      const option = find(controls);
      assert.ok(option,`Missing inline capture action: ${label}`);
      await option.click({isTrusted:true});
      return receipt.textContent;
    },
  };
}

test("FluentRead can collect the word when the popup mounts before the selectionchange event", async (t) => {
  const ui = await fluentReadFixture();
  t.after(ui.stop);
  ui.select(ui.source("It has a consequence for the future.","consequence"));
  ui.open("consequence");
  ui.event("selectionchange");
  ui.select(null);
  assert.match(await ui.save(),/^已收录/);
  assert.deepEqual(ui.messages.map(({route,clip}) => [route,clip.text,clip.context,clip.translation]),
    [["save","consequence","It has a consequence for the future.","影响"]]);
});

test("FluentRead follows a replacement word on the same popup and rejects a heading without a matching selection", async (t) => {
  const ui = await fluentReadFixture();
  t.after(ui.stop);
  ui.select(ui.source("The cause is unknown.","cause"));
  ui.event("selectionchange");
  const repaint = ui.open("cause");
  ui.select(ui.source("It has a consequence for the future.","consequence"));
  ui.event("mouseup");
  ui.select(null);
  repaint("consequence");
  assert.match(await ui.save(),/^已收录/);
  assert.equal(ui.messages[0].clip.context,"It has a consequence for the future.");

  repaint("future");
  assert.match(await ui.save(),/重新划选原文/);
  assert.equal(ui.messages.length,1);
});

test("one FluentRead click saves the recovered X sentence directly into the learning library", async t => {
  const url = "https://x.com/example/status/123";
  let saved = {};
  const store = new LearningStore({get:async()=>saved,set:async next=>{saved=structuredClone(next);}},true);
  const ui = await fluentReadFixture(url,{send:async ({route,clip}) => {
    assert.equal(route,"save");
    return {result:await store.capture(clip)};
  }});
  t.after(ui.stop);
  ui.addPost("https://x.com/reply/status/456","Bad luck had a consequence yesterday.");
  ui.addPost(url,"I have been thinking about this. It will have a great consequence on what future world we live in.");
  ui.open("consequence");
  assert.match(await ui.save(),/^已收录/);
  assert.equal(ui.messages.length,1);
  assert.equal(ui.previews.length,0);
  const [entry] = (await store.read()).records;
  assert.equal(entry.text,"consequence");
  assert.equal(entry.context,"It will have a great consequence on what future world we live in.");
  assert.equal(entry.url,url);
  assert.equal(entry.translation,"影响");
  assert.match(await ui.save(),/已在/);
  assert.equal((await store.read()).records.length,1);
});

test("one FluentRead click saves the matching X Article sentence after the selection disappears", async t => {
  const url = "https://x.com/alexandr_wang/status/2124636606959345776";
  const sentence = "How humanity acts over the next year will have great consequence on what future world we live in.";
  let saved = {};
  const store = new LearningStore({get:async()=>saved,set:async next=>{saved=structuredClone(next);}},true);
  const ui = await fluentReadFixture(url,{send:async ({route,clip}) => {
    assert.equal(route,"save");
    return {result:await store.capture(clip)};
  }});
  t.after(ui.stop);
  ui.addArticle(url,`Superintelligence is arriving. ${sentence}`,"The next paragraph is about something else.");
  ui.addPost("https://x.com/reply/status/456","A reply mentions a different consequence.");
  ui.open("consequence");
  assert.match(await ui.save(),/^已收录/);
  assert.deepEqual(ui.messages.map(({route}) => route),["save"]);
  assert.equal(ui.previews.length,0);
  const [entry] = (await store.read()).records;
  assert.equal(entry.text,"consequence");
  assert.equal(entry.context,sentence);
  assert.equal(entry.url,url);
  assert.equal(entry.translation,"影响");
});

test("FluentRead keeps a selection in read-only article text and skips active editors", async t => {
  const ui = await fluentReadFixture();
  t.after(ui.stop);
  const sentence = "This consequence matters.";
  ui.select(ui.source(sentence,"consequence","false"));
  const repaint = ui.open("consequence");
  ui.select(null);
  assert.match(await ui.save(),/^已收录/);
  assert.equal(ui.messages[0].clip.context,sentence);

  ui.select(ui.source("That draft is private.","draft","true"));
  repaint("draft");
  assert.match(await ui.save(),/重新划选原文/);
  assert.equal(ui.messages.length,1);
});

test("FluentRead does not guess between occurrences in different paragraphs of an X Article", async t => {
  const url = "https://x.com/example/status/123";
  const ui = await fluentReadFixture(url);
  t.after(ui.stop);
  ui.addArticle(url,"The consequence is clear.","Another consequence surprised us.");
  ui.open("consequence");
  assert.match(await ui.save(),/重新划选原文/);
  assert.equal(ui.messages.length,0);
});

test("a FluentRead capture without a definition saves the sentence as pending in one click", async t => {
  let saved = {};
  const store = new LearningStore({get:async()=>saved,set:async next=>{saved=structuredClone(next);}},true);
  const ui = await fluentReadFixture(undefined,{meaning:false,send:async ({route,clip}) =>
    ({result:route === "meaning" ? null : await store.capture(clip)})});
  t.after(ui.stop);
  ui.select(ui.source("It has a glumph for the future.","glumph"));
  ui.open("glumph");
  assert.match(await ui.save(),/^已暂存，待补释义/);
  assert.deepEqual(ui.messages.map(message=>message.route),["save"]);
  assert.equal(ui.messages[0].clip.lookupMissing,true);
  assert.equal((await store.read()).records[0].pendingMeaning,true);
  assert.equal(ui.previews.length,0);
});

test("FluentRead still captures the original when the optional dictionary lookup fails", async t => {
  let saved = {};
  const store = new LearningStore({get:async()=>saved,set:async next=>{saved=structuredClone(next);}},true);
  const ui = await fluentReadFixture(undefined,{meaning:false,send:async ({route,clip}) =>
    route === "meaning" ? {error:"离线词典无法读取"} : {result:await store.capture(clip)}});
  t.after(ui.stop);
  ui.select(ui.source("It has a glumph for the future.","glumph"));
  ui.open("glumph");
  assert.match(await ui.save(),/^已暂存，待补释义/);
  const [record] = (await store.read()).records;
  assert.equal(record.pendingMeaning,true);
  assert.equal(record.context,"It has a glumph for the future.");
  assert.equal(record.translation,"");
});

test("FluentRead shows choices inline when the desktop needs the user to pick a sense", async t => {
  const ui = await fluentReadFixture(undefined,{send:async ({route,clip}) => {
    assert.equal(route,"save");
    return {result:clip.senseId ? {state:"encounter",id:clip.senseId} :
      {state:"choose",senses:[{id:"impact",translation:"影响",context:"An earlier example."}]}};
  }});
  t.after(ui.stop);
  ui.select(ui.source("It has a consequence for the future.","consequence"));
  ui.open("consequence");
  assert.match(await ui.save(),/请选择这次原句所属的义项/);
  assert.equal(ui.previews.length,0);
  assert.match(await ui.choose("补到这个义项"),/^已在/);
  assert.equal(ui.messages.at(-1).clip.senseId,"impact");
});

test("FluentRead leaves an ambiguous repeated word for the user to reselect", async t => {
  const url = "https://x.com/example/status/123";
  const ui = await fluentReadFixture(url);
  t.after(ui.stop);
  ui.addPost(url,"The consequence is clear. Another consequence surprised us.");
  ui.open("consequence");
  assert.equal(ui.read(),undefined);
  assert.match(await ui.save(),/重新划选原文/);
  assert.equal(ui.messages.length,0);
});

test("the in-page save uses the selected term's meaning with or without a supplied paragraph translation", async () => {
  let saved = {};
  const store = new LearningStore({
    get: async () => structuredClone(saved),
    set: async (next) => { saved = structuredClone(next); },
  }, true);
  const pending = new Map();
  const requests = [];
  const dictionary = {luggage:"行李",shelter:"庇护所"};
  let source = "folio";
  const overlay = await page({ source: () => source, async sendMessage({ route, clip }) {
    if (route === "probe") return { result: { known: false, hasHistory: false } };
    if (route === "meaning") return new Promise((resolve) => pending.set(clip.text, resolve));
    if (route === "save") {
      requests.push(clip);
      const meaning = clip.lookupMissing && dictionary[clip.text];
      return { result:await store.capture(meaning ? {...clip,translation:meaning,deferMeaning:false} : clip) };
    }
    throw Error(`Unexpected route ${route}`);
  } });
  await overlay.open({
    clip: {
      text: "shelter", context: "They sought shelter and food.",
      type: "web", title: "Fixture", url: "https://example.test/",
    },
  });
  await setImmediate();
  const save = overlay.button("收录到拾页");
  const term = overlay.find((el) => el.tag === "input");
  const clickSave = () => save.onclick({ isTrusted: true });

  assert.ok(pending.has("shelter"), "the meaning preview starts without a click");
  pending.get("shelter")({ result: { meaning: "庇护所", from: "离线词典" } });
  await setImmediate();
  await clickSave();
  assert.equal(requests[0].translation,"庇护所");
  assert.equal((await store.read()).records[0]?.translation, "庇护所");

  term.value = "food";
  term.oninput();
  await clickSave();
  assert.equal(requests[1].translation,"");
  assert.equal(requests[1].lookupMissing,true);
  const records = (await store.read()).records;
  const deferred = records.find(record => record.text === "food");
  assert.equal(records.length, 2);
  assert.equal(deferred.pendingMeaning,true, "the new term must not save using the old meaning");
  assert.equal(deferred.translation,"");
  assert.match(overlay.status(), /待补释义/);

  await store.resolveMeaning({id:deferred.id,translation:"食物"});
  assert.equal((await store.read()).records.find((row) => row.text === "food")?.translation, "食物");

  source = "fluentread";
  const pageTranslation = { provider: "fluentread", value: "他们把行李放在门边。" };
  await overlay.open({
    clip: {
      text: "luggage", context: "They put the luggage by the door.", pageTranslation,
      type: "web", title: "Fixture", url: "https://example.test/",
    },
  });
  const fluentSave = overlay.button("收录到拾页");
  await setImmediate();
  assert.ok(pending.has("luggage"), "a paragraph translation still permits a preview of the selected word");
  await fluentSave.onclick({ isTrusted: true });
  assert.equal(requests.at(-1).lookupMissing,true);
  assert.equal(requests.at(-1).translation,"");
  pending.get("luggage")({ result: { meaning: "行李", from: "离线词典" } });
  const entry = (await store.read()).records.find((row) => row.text === "luggage");
  assert.equal(entry?.translation, "行李");
  assert.deepEqual(entry?.pageTranslation, pageTranslation);
});

const lessonClip = {
  type: "web", title: "Fixture", url: "https://example.test/new",
  text: "work out", context: "I work out in the morning.",
};
const click = (button) => button.onclick({ isTrusted: true });

test("the browser sends its actual version and permission with the capture request", async () => {
  let request;
  const rpc = await browserScript("rpc", {
    chrome: {
      runtime: { getManifest: () => browserManifest },
      permissions: { contains: async () => true },
      storage: {local:{get:async () => ({folioFluentReadEnabled:true})}},
    },
    AbortSignal,
    fetch: async (url, options) => {
      request = { url, payload: JSON.parse(options.body) };
      return { ok: true, json: async () => ({ result: { state: "pending", id: "clip-1" } }) };
    },
  });
  const result = await rpc.localRequest("save", { ...lessonClip, deferMeaning: true, translation: "" }, "token");
  assert.equal(request.url, "http://127.0.0.1:43179/capture");
  assert.deepEqual(request.payload.assistant, { version: browserManifest.version, protocol: 3, fluentReadEnabled: true });
  assert.equal(request.payload.deferMeaning, true);
  assert.equal(result.state, "pending");
});

test("website permission for the selection bubble alone does not report FluentRead as enabled", async () => {
  let assistant;
  const rpc = await browserScript("rpc", {
    chrome: {
      runtime:{getManifest:() => browserManifest},
      permissions:{contains:async () => true},
      storage:{local:{get:async () => ({folioSelectionBubble:true,folioFluentReadPreference:false})}},
    },
    AbortSignal,
    fetch:async (_url,{body}) => {
      assistant = JSON.parse(body).assistant;
      return {ok:true,json:async () => ({result:{desktopVersion:"0.7.1",protocol:3}})};
    },
  });
  await rpc.localRequest("ping",{},"token");
  assert.equal(assistant.fluentReadEnabled,false);
});

test("pairing stops with an update prompt when the desktop returns the legacy ping response", async () => {
  const rpc = await browserScript("rpc", {
    chrome: {
      runtime: { getManifest: () => browserManifest },
      permissions: { contains: async () => false },
      storage: {local:{get:async () => ({})}},
    },
    AbortSignal,
    fetch: async () => ({ ok: true, json: async () => ({ result: "Folio" }) }),
  });
  await assert.rejects(() => rpc.localRequest("ping", {}, "token"), /更新.*桌面/);
});

test("an explicit pending capture submits the original context without a gloss", async () => {
  const requests = [];
  const overlay = await page({ async sendMessage({ route, clip }) {
    if (route === "probe") return { result: { known: false, hasHistory: false } };
    if (route === "meaning") return { result: null };
    assert.equal(route, "save");
    requests.push(clip);
    return { result: { state: "pending", id: "clip-1" } };
  } });
  await overlay.open({ clip: lessonClip });
  const defer = overlay.button("先存原句，稍后补释义");
  assert.ok(defer && !defer.hidden);
  await click(defer);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].translation, "");
  assert.equal(requests[0].deferMeaning, true);
  assert.equal(requests[0].context, lessonClip.context);
  assert.match(overlay.status(), /已暂存，待补释义/);
});

test("a sense decision without a write offers the previous context and submits only the chosen sense", async () => {
  const requests = [];
  const overlay = await page({ async sendMessage({ route, clip }) {
    assert.equal(route, "save");
    requests.push(clip);
    return { result: clip.senseId
      ? { state: "encounter", id: "old-sense" }
      : { state: "choose", senses: [{ id: "old-sense", translation: "锻炼", context: "We work out on Fridays." }] } };
  } });
  await overlay.open({ clip: lessonClip, meaning: "健身" });
  await click(overlay.button("收录到拾页"));
  assert.equal(requests.length, 1);
  assert.doesNotMatch(overlay.status(), /已收录|已保存|已在/);
  assert.ok(overlay.find((el) => el.textContent?.includes("We work out on Fridays.")));
  assert.ok(overlay.button("作为新义项收录"));
  await click(overlay.button("补到这个义项"));
  assert.equal(requests[1].senseId, "old-sense");
  assert.equal(requests[1].translation, "健身");
  assert.match(overlay.status(), /已在.*记下这次重遇/);
});

test("a failed capture keeps the selection for retry and independent file export until capture is acknowledged", async () => {
  const requests = [];
  let acknowledge;
  const overlay = await page({ async sendMessage({ route, clip }) {
    assert.equal(route, "save");
    requests.push(clip);
    if (requests.length === 1) return { error: "桌面学习库未连接。" };
    return new Promise((resolve) => { acknowledge = resolve; });
  } });
  await overlay.open({ clip: lessonClip, meaning: "锻炼" });
  await click(overlay.button("收录到拾页"));
  assert.match(overlay.status(), /尚未确认收录.*未连接/);
  overlay.outside();
  assert.ok(overlay.isOpen(), "clicking back into the page should keep an offline capture available");
  const file = overlay.button("保存片段文件");
  assert.ok(file && !file.hidden);
  await click(file);
  const exported = await overlay.download();
  assert.match(exported.name, /\.folio$/);
  assert.deepEqual(exported.content, { format: "folio-encounter-1", ...lessonClip, meaning: "锻炼", kind: "表达" });
  const retry = overlay.button("重试");
  assert.ok(retry && !retry.hidden);
  const saving = click(retry);
  await setImmediate();
  assert.deepEqual(requests[1], requests[0]);
  assert.doesNotMatch(overlay.status(), /已收录|已在/);
  acknowledge({ result: { state: "created", id: "clip-1" } });
  await saving;
  assert.match(overlay.status(), /已收录/);
  overlay.outside();
  assert.ok(!overlay.isOpen(), "after acknowledgment the card can close normally");
});

test("explicitly creating a new sense uses the user's independent reading as its gloss", async () => {
  const requests = [];
  const overlay = await page({ async sendMessage({ route, clip }) {
    if (route === "probe") return { result: { known: true, tryNew: true, hasHistory: true } };
    if (route === "meaning") return {result:null};
    assert.equal(route, "save");
    requests.push(clip);
    return { result: clip.senseId
      ? { state: "created", id: "new-sense" }
      : { state: "choose", senses: [{ id: "old-sense", translation: "奏效", context: "The plan worked out." }] } };
  } });
  await overlay.open({ clip: lessonClip });
  await setImmediate();
  const reading = overlay.find((el) => el.tag === "input" && el.maxLength === 500);
  reading.value = "锻炼";
  await click(overlay.button("记录这次独立理解"));
  await click(overlay.button("作为新义项收录"));
  assert.equal(requests[0].independent, true);
  assert.equal(requests[1].independent, false);
  assert.equal(requests[1].senseId, "new");
  assert.equal(requests[1].translation, "锻炼");
});

test("a late dictionary response cannot save a gloss after the user chose to defer it", async () => {
  const requests = [];
  let meaning;
  const overlay = await page({ async sendMessage({ route, clip }) {
    if (route === "probe") return { result: { known: false, hasHistory: false } };
    if (route === "meaning") {
      if (meaning) return { result: { meaning: "锻炼", from: "离线词典" } };
      return new Promise((resolve) => { meaning = resolve; });
    }
    assert.equal(route, "save");
    requests.push(clip);
    return { result: { state: "pending", id: "clip-1" } };
  } });
  await overlay.open({ clip: lessonClip });
  await setImmediate();
  await click(overlay.button("先存原句，稍后补释义"));
  meaning({ result: { meaning: "锻炼", from: "离线词典" } });
  await setImmediate();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].deferMeaning, true);
  assert.equal(requests[0].lookupMissing, false);
  assert.match(overlay.status(), /已暂存，待补释义/);
});

test("a receipt without a saved record id keeps capture unconfirmed", async () => {
  const overlay = await page({ async sendMessage({ route }) {
    assert.equal(route, "save");
    return { result: { state: "created" } };
  } });
  await overlay.open({ clip: lessonClip, meaning: "锻炼" });
  await click(overlay.button("收录到拾页"));
  assert.match(overlay.status(), /尚未确认收录/);
  assert.ok(overlay.button("重试"));
});

test("the browser action popup hands an offline capture to the page before losing focus", async () => {
  const elements = new Map();
  const handoffs = [];
  let closed = false;
  const document = {
    createElement: () => ({ dataset: {}, value: "", replaceChildren() {} }),
    createTextNode: textContent => ({ textContent }),
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, this.createElement());
      return elements.get(id);
    },
  };
  await browserScript("popup", {
    document, window: { close() { closed = true; } }, URL, URLSearchParams, AbortSignal,
    fetch: async (url) => {
      if (url.endsWith("/capture")) throw Error("offline");
      const result = url.endsWith("/ping")
        ? { desktopVersion: "0.7.0", protocol: 3 }
        : { known: false, tryNew: false, step: 0 };
      return { ok: true, json: async () => ({ result }) };
    },
    chrome: {
      permissions: { contains: async () => false },
      commands: { getAll: async () => [{ name: "study-here", shortcut: "⌥⇧J" }] },
      runtime: { getManifest: () => browserManifest, getURL: (path) => path },
      storage: { local: { get: async () => ({ folioPair: "token", folioSource: "folio" }) } },
      tabs: { query: async () => [{ id: 42, url: lessonClip.url }] },
      scripting: { async executeScript(request) {
        if (request.args[0] === "src/content/encounter.js") return [{ result: { clip: lessonClip } }];
        handoffs.push(JSON.parse(JSON.stringify(request)));
        return [{ result: true }];
      } },
    },
  });
  assert.match(document.getElementById("shortcut-hint").textContent, /⌥⇧J/);
  document.getElementById("meaning").value = "锻炼";
  await click(document.getElementById("save"));
  assert.equal(handoffs.length, 1, document.getElementById("status").textContent);
  assert.equal(handoffs[0].target.tabId, 42);
  assert.equal(handoffs[0].args[1].clip.context, lessonClip.context);
  assert.equal(handoffs[0].args[1].meaning, "锻炼");
  assert.equal(handoffs[0].args[2].payload.translation, "锻炼");
  assert.match(handoffs[0].args[2].error, /未连接/);
  assert.ok(closed);
});
