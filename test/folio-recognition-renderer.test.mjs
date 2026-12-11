import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setImmediate } from "node:timers/promises";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { buildSync } from "esbuild";
import { LearningStore } from "../src/learning/store.js";

const html = readFileSync(new URL("../desk/app/index.html",import.meta.url),"utf8");
const script = buildSync({entryPoints:[fileURLToPath(new URL("../desk/app/renderer.ts",import.meta.url))],
  bundle:true,platform:"browser",write:false}).outputFiles[0].text;
const captureAt = +new Date(2026,10,23,17);
const studyAt = +new Date(2026,10,24,12);

class Element {
  children = [];
  dataset = {};
  value = "";
  content = "";
  open = false;
  parent = null;
  constructor(tag) {
    this.tag = tag;
    const classes = new Set();
    this.classList = {add:key=>classes.add(key),remove:key=>classes.delete(key),contains:key=>classes.has(key),
      toggle(key,state) { if (state) classes.add(key); else classes.delete(key); }};
  }
  get textContent() { return this.content + this.children.map(node=>node.textContent).join(""); }
  set textContent(text) { this.replaceChildren(); this.content = String(text); }
  get isConnected() { return this.tag === "body" || Boolean(this.parent?.isConnected); }
  append(...nodes) {
    for (const node of nodes) {
      if (node.parent) node.parent.children = node.parent.children.filter(other=>other!==node);
      this.children.push(node);
      node.parent = this;
    }
  }
  replaceChildren(...nodes) {
    for (const node of this.children) node.parent = null;
    this.children = [];
    this.content = "";
    this.append(...nodes);
  }
  get all() { return this.children.flatMap(node=>[node,...node.all]); }
  querySelector(selector) { return this.all.find(node=>selector === ".message" ? node.className === "message" : node.tag === selector); }
  setAttribute() {}
  addEventListener() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  focus() {}
}

async function open(db, persisted, judge, now = () => studyAt) {
  const root = new Element("body");
  const main = new Element("main");
  root.append(main);
  root.classList.add("compact");
  const nodes = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(([,id])=>[id,new Element(id === "dialog" ? "dialog" : "div")]));
  main.append(...Object.values(nodes).filter(node=>node!==nodes["dialog-body"]));
  nodes.dialog.append(nodes["dialog-body"]);
  const nav = ["read","growth","library"].map(page => {
    const node = new Element("button"); node.dataset.page = page; root.append(node); return node;
  });
  const document = {body:root, getElementById:id=>nodes[id],createElement:tag=>new Element(tag),
    createTextNode(text) {const node = new Element("text"); node.textContent = text; return node;},
    querySelectorAll:()=>nav,querySelector:selector=>root.querySelector(selector)};
  const localStorage = {getItem:key=>persisted.get(key),setItem:(key,value)=>persisted.set(key,value)};
  const folio = {status:async()=>null,changes() {},startDaily() {},
    study(command, data) {
      switch (command) {
        case "read": return db.read();
        case "linkStatus": return Promise.resolve(null);
        case "captureNotes": case "captureBatch": return Promise.resolve(null);
        case "windowMode": case "linkError": return Promise.resolve(undefined);
        case "meaningPreferences": return db.configure({meaningMode:data.mode});
        case "showPrompt": return db.showPrompt(data,now());
        case "meaningExposure": return db.exposeMeaning(data,now());
        case "meaningAttempt": return db.meaning(data,now());
        case "judgeMeaning": return judge(data);
        case "coachFeedback": return judge(data);
        case "lesson": return db.lesson(data,now());
        case "replay": return db.replay(data,now());
        case "translateMeaning": assert.equal(data,"glumph"); return "影响";
        case "resolveMeaning": return db.resolveMeaning(data,now());
        default: throw Error(`Unexpected bridge call ${command}`);
      }
    }};
  class Clock extends Date {
    static now() { return now(); }
    constructor(...args) { super(...(args.length ? args : [now()])); }
  }
  runInNewContext(script,{document,window:{folio},localStorage,Date:Clock,URL,setTimeout:()=>0,clearTimeout() {}});
  await setImmediate();
  const panel = nodes["dialog-body"];
  function button(name, panelOnly = true) {
    const result = (panelOnly ? panel : root).all.find(n=>n.tag === "button" && n.textContent.startsWith(name));
    assert.ok(result,`Missing button ${name}`);
    return result;
  }
  return {panel,nodes,nav,button,click:(name,panelOnly)=>button(name,panelOnly).onclick()};
}

test("word practice and daily study share a suspended answer, next mode, and confirmed result",async () => {
  let data = {};
  const db = new LearningStore({get:async()=>structuredClone(data),set:async incoming=>{data=structuredClone(incoming);}},true);
  const rows = [["They charge ten dollars for breakfast.","收费"],["I charge the battery.","充电"],
    ["They charge him with theft.","指控"],["The soldiers charge uphill.","冲锋"]];
  for (const [i,[context,translation]] of rows.entries()) await db.capture({text:"charge",context,translation,url:"",title:"Examples",kind:"词汇",senseId:"new"},captureAt+i);
  await db.configure({meaningMode:"choice"});
  const [first,second] = (await db.read()).records;
  const persisted = new Map();
  let reply;
  const judge = () => new Promise(resolve=>{reply=resolve;});
  let ui = await open(db,persisted,judge);
  ui.nav.find(n=>n.dataset.page === "library").onclick();
  await ui.click("词汇卡",false);
  await ui.click("先练今日词卡",false);
  assert.match(ui.panel.textContent,/They charge ten dollars/);
  assert.equal(ui.panel.all.filter(n=>n.className === "word-choice").length,4);
  await ui.click("下题改用填释义");
  assert.equal(ui.panel.all.filter(n=>n.className === "word-choice").length,4);
  await ui.click("收费");
  assert.match(ui.panel.textContent,/正确释义　收费.*答对/s);
  assert.equal((await db.read()).records[0].course,undefined);

  ui = await open(db,persisted,judge);
  await ui.nodes["mini-review"].onclick();
  assert.match(ui.panel.textContent,/你的作答　收费/);
  await ui.click("下一题");
  assert.match(ui.panel.textContent,/I charge the battery/);
  assert.equal((await db.read()).records.find(c=>c.id===first.id).course.stage,"recall");
  const input = ui.panel.querySelector("textarea");
  assert.ok(input);
  input.value = "收取电费"; input.oninput();
  const pending = ui.click("核对释义");
  assert.doesNotMatch(ui.panel.textContent,/我来核对|本题正确|本题错误|改判/);
  reply({verdict:"unsure",reusable:false,reason:"无法确定。"});
  await pending;
  assert.match(ui.panel.textContent,/待判分/);
  assert.doesNotMatch(ui.panel.textContent,/正确释义/);
  assert.equal((await db.read()).records.find(c=>c.id===second.id).course,undefined);
  ui = await open(db,persisted,judge);
  await ui.nodes["mini-review"].onclick();
  assert.match(ui.panel.textContent,/收取电费/);
  const retry = ui.click("重试判分");
  reply({verdict:"wrong",reusable:false,reason:"测试用判定。"});
  await retry;
  assert.match(ui.panel.textContent,/答错/);
  await ui.click("下一题");
  const row = (await db.read()).records.find(c=>c.id===second.id);
  assert.equal(row.course.history[0].meaning.judgedBy,"ai");
  assert.equal(row.course.history[0].meaning.result,"wrong");
  assert.equal(row.acceptedMeanings,undefined);
});

test("an unfinished self-rating from an older version resumes as an ungraded answer", async () => {
  let data = {};
  const db = new LearningStore({get:async()=>structuredClone(data),set:async next=>{data=structuredClone(next);}},true);
  await db.capture({text:"charge",context:"They charge for breakfast.",translation:"收费",url:"",title:"",kind:"词汇"},captureAt);
  await db.configure({meaningAI:false});
  const persisted = new Map(), noAI = () => assert.fail("AI was disabled");
  let ui = await open(db,persisted,noAI);
  await ui.nodes["mini-review"].onclick();
  const key = "folio.lessonDrafts.v1", state = JSON.parse(persisted.get(key));
  const old = state.drafts[state.active.key];
  old.answer = "居住";
  old.recognition = {mode:"fill",phase:"feedback",result:"correct",judgedBy:"manual",answeredAt:studyAt};
  persisted.set(key,JSON.stringify(state));
  ui = await open(db,persisted,noAI);
  await ui.nodes["mini-review"].onclick();
  assert.match(ui.panel.textContent,/居住.*待判分/s);
  await ui.click("重试判分");
  assert.match(ui.panel.textContent,/AI 判释义已关闭/);
  assert.doesNotMatch(ui.panel.textContent,/本题正确|答对|正确释义/);
  assert.equal((await db.read()).records[0].course,undefined);
});

test("a Google candidate leaves the excerpt pending until the user saves the reviewed meaning", async () => {
  let data = {};
  const db = new LearningStore({get:async()=>structuredClone(data),set:async incoming=>{data=structuredClone(incoming);}},true);
  await db.capture({text:"glumph",context:"It has a glumph for the future.",translation:"",deferMeaning:true,
    url:"",title:"Example",kind:"词汇"},captureAt);
  const ui = await open(db,new Map(),()=>{throw Error("unexpected AI");});
  await ui.click("去补释义",false);
  await ui.click("补释义",false);
  await ui.click("翻译 API 补释义");
  const input = ui.panel.querySelector("textarea");
  assert.equal(input.value,"影响");
  assert.equal((await db.read()).records[0].pendingMeaning,true);
  input.value = "产生影响";
  await ui.click("确认并保存释义");
  const [entry] = (await db.read()).records;
  assert.equal(entry.pendingMeaning,undefined);
  assert.equal(entry.translation,"产生影响");
  assert.equal(entry.due,+new Date(2026,10,25));
});

test("feedback confirmed over midnight keeps the answer time and counts on confirmation day", async () => {
  let data = {};
  let time = studyAt;
  const db = new LearningStore({get:async()=>structuredClone(data),set:async incoming=>{data=structuredClone(incoming);}},true);
  await db.capture({text:"charge",context:"They charge a fee.",translation:"收费",url:"",title:"Examples",kind:"词汇"},captureAt);
  const ui = await open(db,new Map(),() => {throw Error("unexpected AI");},() => time);
  await ui.nodes["mini-review"].onclick();
  const input = ui.panel.querySelector("textarea");
  input.value="收费"; input.oninput();
  await ui.click("核对释义");
  assert.match(ui.panel.textContent,/答对/);
  await db.capture({text:"snow",context:"It may snow tonight.",translation:"下雪",url:"",title:"Older",kind:"词汇"},captureAt-2*86400000);
  time += 86400000;
  await ui.click("完成");
  assert.match(ui.panel.textContent,/It may snow tonight/);
  const entry = (await db.read()).records[0].course.history[0];
  assert.equal(entry.at,time);
  assert.equal(entry.meaning.answeredAt,studyAt);
});

test("a locally correct expression answer resumes with a verdict and needs no self-rating", async () => {
  let data = {};
  const db = new LearningStore({get:async()=>structuredClone(data),set:async next=>{data=structuredClone(next);}},true);
  await db.capture({text:"take a rain check",context:"Can I take a rain check?",translation:"改天再约",url:"",title:"Example",kind:"表达"},captureAt);
  const persisted = new Map();
  const judge = () => assert.fail("A matching local answer must not call AI");
  let now = studyAt;
  let ui = await open(db,persisted,judge,() => now);
  await ui.nodes["mini-review"].onclick();
  const input = ui.panel.querySelector("textarea");
  input.value = "改天再约。"; input.oninput();
  await ui.click("核对释义");
  assert.match(ui.panel.textContent,/正确释义.*答对/s);
  assert.equal((await db.read()).records[0].course,undefined);
  ui = await open(db,persisted,judge,() => now);
  await ui.nodes["mini-review"].onclick();
  assert.match(ui.panel.textContent,/正确释义.*答对/s);
  now += 86400000;
  await ui.click("完成");
  const [attempt] = (await db.read()).records[0].course.history;
  assert.equal(attempt.outcome,"independent");
  assert.equal(attempt.at,now);
});

test("source review sends a non-matching typed answer to AI and saves its verdict", async () => {
  let data = {};
  const db = new LearningStore({get:async()=>structuredClone(data),set:async next=>{data=structuredClone(next);}},true);
  const entry = {text:"take a rain check",context:"Can I take a rain check?",translation:"改天再约",url:"https://example.test/story",title:"Example",kind:"表达"};
  await db.capture(entry,captureAt);
  await db.configure({meaningAI:true});
  let called = false;
  const ui = await open(db,new Map(),payload => {
    called = true;
    assert.equal(payload.sourceMode,"read");
    assert.equal(payload.context,entry.context);
    assert.equal(payload.answer,"下次再约吧");
    return {verdict:"correct",reusable:false,reason:"这句是在把邀约推到下次。"};
  });
  await ui.click("用读过或看过的内容自检",false);
  ui.panel.querySelector("select").value = "0";
  await ui.click("开始自检");
  const input = ui.panel.querySelector("input");
  assert.ok(input,"Source review must let the user write the meaning");
  input.value = "下次再约吧";
  await ui.click("核对释义");
  assert.equal(called,true);
  assert.match(ui.panel.textContent,/AI 核对.*答对/);
  await ui.click("继续");
  assert.equal((await db.read()).records[0].replays[0].result,"solo");
});

test("source review leaves a failed judgment pending and preserves help when the same answer is retried", async () => {
  let data = {};
  const db = new LearningStore({get:async()=>structuredClone(data),set:async next=>{data=structuredClone(next);}},true);
  const entry = {text:"take a rain check",context:"Can I take a rain check?",translation:"改天再约",url:"https://example.test/story",title:"Example",kind:"表达"};
  await db.capture(entry,captureAt);
  await db.configure({meaningAI:true});
  let requests = 0;
  const ui = await open(db,new Map(),payload => {
    assert.equal(payload.answer,"下次再约吧");
    if (++requests === 1) throw Error("服务暂时不可用");
    return {verdict:"correct",reusable:false,reason:"这句是在把邀约推到下次。"};
  });
  await ui.click("用读过或看过的内容自检",false);
  ui.panel.querySelector("select").value = "0";
  await ui.click("开始自检");
  const input = ui.panel.querySelector("input");
  input.value = "下次再约吧"; input.oninput();
  await ui.click("核对释义");
  assert.match(ui.panel.textContent,/待判.*服务暂时不可用/);
  assert.doesNotMatch(ui.panel.textContent,/与我想的一致|继续/);
  assert.equal((await db.read()).records[0].replays,undefined);
  await ui.click("查看参考释义");
  await ui.click("用过提示后再答");
  assert.equal(ui.panel.querySelector("input").value,"下次再约吧");
  await ui.click("核对释义");
  await ui.click("继续");
  assert.equal((await db.read()).records[0].replays[0].result,"help");
});

test("a learner can confirm the AI verdict on a grammatically varied sentence without self-rating", async () => {
  let data = {};
  const db = new LearningStore({get:async()=>structuredClone(data),set:async next=>{data=structuredClone(next);}},true);
  const clip = {text:"take a rain check",context:"Can I take a rain check?",translation:"改天再约",url:"",title:"Example",kind:"表达"};
  const {id} = await db.capture(clip,captureAt - 6*86400000);
  let row = (await db.read()).records[0];
  await db.lesson({id,stage:"recall",due:row.due,...clip,outcome:"independent"},row.due);
  row = (await db.read()).records[0];
  await db.lesson({id,stage:"rebuild",due:row.due,...clip,outcome:"independent",answer:clip.text},row.due);
  let aiCalls = 0;
  const ui = await open(db,new Map(),payload => {
    aiCalls++;
    assert.equal(payload.grade,true);
    assert.equal(payload.answer,"I took a rain check on coffee with Mei.");
    return {verdict:"correct",note:"took a rain check 在这里用法正确。"};
  });
  await ui.nodes["mini-review"].onclick();
  const input = ui.panel.querySelector("textarea");
  input.value = "I took a rain check on coffee with Mei."; input.oninput();
  await ui.click("提交造句");
  assert.equal(aiCalls,1);
  assert.match(ui.panel.textContent,/AI 核对.*答对/);
  await ui.click("继续");
  const latest = (await db.read()).records[0];
  assert.equal(latest.course.stage,"maintain");
  assert.equal(latest.course.history.at(-1).outcome,"independent");
});
