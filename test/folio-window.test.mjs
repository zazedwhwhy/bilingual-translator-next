import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { setImmediate, setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { buildSync } from "esbuild";
import { publishMacCompanion } from "../desk/app/mac-companion.ts";

async function launch(t, args = [], {platform = "win32", login = false} = {}) {
  const folder = await mkdtemp(join(tmpdir(), "folio-window-"));
  t.after(() => rm(folder, {recursive:true,force:true}));
  const filename = fileURLToPath(new URL("../desk/app/main.ts", import.meta.url));
  const main = buildSync({
    entryPoints: [filename], bundle: true, platform: "node", format: "cjs",
    external: ["electron"], write: false,
  }).outputFiles[0].text;

  let window;
  let tray;
  let exited = false;
  let options;
  let respond;
  let ready;
  let loginItem;
  let workArea = { x: 0, y: 0, width: 1200, height: 800 };
  const loginCalls = [];
  const shortcuts = new Map();
  const handlers = new Map();
  const execPath = join(folder,"Folio.exe");
  const delivered = [];
  const app = new EventEmitter();
  Object.assign(app, {
    isPackaged: true,
    setName() {},
    setPath() {},
    getPath: () => folder,
    requestSingleInstanceLock: () => true,
    whenReady: () => ({ then(callback) { ready = callback(); } }),
    getLoginItemSettings(settings) {
      if (platform === "darwin") return {openAtLogin:!!loginItem,wasOpenedAtLogin:login};
      const matches = loginItem?.path === settings.path &&
        JSON.stringify(loginItem.args) === JSON.stringify(settings.args);
      return {openAtLogin:matches, executableWillLaunchAtLogin:matches, launchItems:matches ? [{...loginItem,scope:"user",enabled:true}] : []};
    },
    setLoginItemSettings(settings) {
      loginCalls.push(settings);
      loginItem = settings.openAtLogin ? settings : undefined;
    },
    quit() {
      app.emit("before-quit");
      window.close();
      if (!window.closed) return;
      app.emit("will-quit");
      exited = true;
    },
  });
  class Window extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), {
      setWindowOpenHandler() {}, session: { setPermissionRequestHandler() {} }, send: name => delivered.push(name),
      mainFrame: {url:pathToFileURL(join(dirname(filename),"index.html")).href},
    });
    visible = false;
    closed = false;
    constructor(options) {
      super();
      window = this;
      this.options = options;
      const {x, y, width, height} = options;
      this.bounds = {x, y, width, height};
    }
    async loadFile() { this.emit("ready-to-show"); }
    getBounds() { return {...this.bounds}; }
    setBounds(bounds) { this.bounds = {...bounds}; }
    setPosition(x, y) { this.bounds = {...this.bounds, x, y}; }
    setResizable(resizable) { this.resizable = resizable; }
    setMinimumSize(width, height) { this.minSize = [width, height]; }
    setAlwaysOnTop(onTop) { this.onTop = onTop; }
    minimize() { this.minimized = true; }
    isMinimized() { return !!this.minimized; }
    restore() { this.minimized = false; }
    showInactive() { this.show(); }
    show() { this.visible = true; }
    focus() {}
    hide() { this.visible = false; }
    close() {
      let prevented = false;
      this.emit("close", { preventDefault() { prevented = true; } });
      if (prevented) return;
      this.closed = true;
      this.hide();
      this.emit("closed");
    }
  }
  class Tray extends EventEmitter {
    constructor() { super(); tray = this; }
    setToolTip() {}
    setContextMenu(menu) { this.menu = menu; }
    destroy() { this.destroyed = true; }
  }
  const electron = {
    app, BrowserWindow: Window, Tray,
    globalShortcut: {
      register(key, callback) {
        if (shortcuts.has(key)) return false;
        shortcuts.set(key,callback);
        return true;
      },
      unregister: key => shortcuts.delete(key),
      unregisterAll: () => shortcuts.clear(),
    },
    nativeImage: {createFromPath: () => ({resize: () => ({})})},
    dialog: { showMessageBox(_window, settings) {
      options = settings;
      return new Promise((resolve) => { respond = resolve; });
    } },
    ipcMain: { handle(name,listener) {handlers.set(name,listener);} },
    Menu: { setApplicationMenu() {}, buildFromTemplate: (items) => items },
    screen: Object.assign(new EventEmitter(), {
      getCursorScreenPoint: () => ({ x: 0, y: 0 }),
      getDisplayNearestPoint: () => ({ workArea }),
      getDisplayMatching: () => ({ workArea }),
    }),
    powerMonitor: new EventEmitter(),
  };
  const require = createRequire(import.meta.url);
  runInNewContext(main, {
    __dirname: dirname(filename),
    require: (id) => id === "electron" ? electron : require(id),
    process:{platform,argv:[execPath,...args],execPath,env:{}}, Buffer, URL, URLSearchParams, crypto, setTimeout, clearTimeout,
    fetch: async () => { throw new Error("Unexpected network request"); },
  });
  await ready;
  return {app,window,delivered,loginCalls,execPath,folder,shortcuts,
    changeWorkArea(bounds) { workArea = bounds; electron.screen.emit("display-metrics-changed"); },
    get tray() {return tray;},get exited() {return exited;},
    get options() {return options;},respond(value) {respond(value);},study(cmd,data) {
      const sender = window.webContents;
      return handlers.get("folio:study")({sender,senderFrame:sender.mainFrame},cmd,data);
    }};
}

test("the global clipboard shortcut opens the capture card and keeps its original binding on conflict", async t => {
  const session = await launch(t);
  const key = "CommandOrControl+Shift+D";
  session.shortcuts.get(key)();
  assert.equal(session.window.visible,true);
  assert.equal(session.delivered.at(-1),"folio:quick-capture");
  session.shortcuts.set("Control+Shift+E", () => {});
  const conflict = await session.study("captureOptions",{enabled:true,refine:false,shortcut:"Control+Shift+E"});
  assert.match(conflict.warning,/已被/);
  assert.equal(conflict.shortcut,key);
  assert.ok(session.shortcuts.has(key));
  await session.study("captureOptions",{enabled:false,refine:false,shortcut:key});
  assert.ok(!session.shortcuts.has(key));
  const written = JSON.parse(await readFile(join(session.folder,"capture-settings.json"),"utf8"));
  assert.equal(written.enabled,false);
  assert.equal(written.refine,false);
  session.app.quit();
  assert.equal(session.shortcuts.size,0);
});

test("retrying a browser save replays its merge receipt so the new source can still be split", async t => {
  const session = await launch(t);
  const origin = {text:"harbor",base:"harbor",translation:"港口",title:"阅读",kind:"词汇",
    url:"https://example.com/first",context:"There is a small harbor."};
  await session.study("capture",origin);
  const arrival = {...origin,url:"https://example.com/new",context:"The ship reached the harbor.",
    smartMerge:true,requestId:"browser-capture-qa"};
  const first = await session.study("capture",arrival);
  assert.equal(first.autoMerged,true);
  const retry = await session.study("capture",arrival);
  assert.equal(retry.autoMerged,true);
  assert.equal(retry.attachedAt,first.attachedAt);
  assert.equal((await session.study("read")).records[0].encounters.length,1);
  const split = await session.study("captureSplit",{...arrival,id:first.id,attachedAt:first.attachedAt,translation:""});
  assert.ok(split.targetId);
});

test("closing Folio can cancel, hide to the tray, reopen, or quit", async (t) => {
  const session = await launch(t);
  const {window,respond,delivered} = session;

  await session.study("windowAction","close");
  assert.equal(window.closed, false, "closing should ask before destroying the window");
  assert.deepEqual([...session.options.buttons], ["在后台运行", "完全退出", "取消"]);
  respond({ response: session.options.cancelId });
  await setImmediate();
  assert.equal(window.visible, true);

  window.close();
  respond({ response: session.options.buttons.indexOf("在后台运行") });
  await setImmediate();
  assert.equal(window.visible, false);
  assert.equal(session.exited, false);
  const tray = session.tray;
  assert.ok(tray.menu.some((item) => item.label === "退出拾页"));

  tray.menu.find((item) => item.label === "打开拾页").click();
  assert.equal(window.visible, true);
  assert.equal(tray.destroyed, true);

  window.close();
  respond({response:0});
  await setImmediate();
  session.tray.emit("balloon-click");
  assert.equal(window.visible,true);
  assert.deepEqual(delivered,["folio:start-daily"]);

  window.close();
  respond({ response: session.options.buttons.indexOf("完全退出") });
  await setImmediate();
  assert.equal(window.closed, true);
  assert.equal(session.exited, true);
});

test("the transparent window returns to its dragged spot after a lesson and manual maximize", async t => {
  const {window, study, folder, changeWorkArea} = await launch(t);
  assert.equal(window.options.frame, false);
  assert.equal(window.options.transparent, true);
  assert.equal(window.options.hasShadow, false);
  const dropped = {x: 280, y: 332, width: 376, height: 258};
  window.setBounds(dropped);
  window.emit("moved");
  await delay(280);
  assert.deepEqual(JSON.parse(await readFile(join(folder, "window-state.json"), "utf8")),
    {compactPos: {x: 280, y: 332}});
  await study("windowMode", "lesson");
  assert.deepEqual(window.getBounds(), {x: 202, y: 36, width: 454, height: 554});
  await study("windowMode", "expanded");
  assert.equal(window.resizable, true);
  assert.deepEqual(window.minSize, [680, 520]);
  assert.deepEqual(window.getBounds(), {x: 0, y: 0, width: 940, height: 700});
  await study("moveExpandedWindow", { x: 120, y: 68 });
  const expanded = { x: 120, y: 68, width: 940, height: 700 };
  assert.deepEqual(window.getBounds(), expanded);
  assert.equal(await study("windowAction", "toggleMaximize"), true);
  await study("moveExpandedWindow", { x: 44, y: 40 });
  assert.deepEqual(window.getBounds(), {x: 0, y: 0, width: 1200, height: 800});
  assert.equal(await study("windowAction", "toggleMaximize"), false);
  assert.deepEqual(window.getBounds(), expanded);
  await study("windowAction", "minimize");
  assert.equal(window.isMinimized(), true);
  window.restore();
  await study("windowMode", "compact");
  assert.deepEqual(window.getBounds(), dropped);
  changeWorkArea({x: 0, y: 24, width: 600, height: 500});
  assert.deepEqual(window.getBounds(), {x: 224, y: 266, width: 376, height: 258});
});

test("a blocked position save is retried before switching away from the compact note", async t => {
  const {window, study, folder} = await launch(t);
  const file = join(folder, "window-state.json");
  await mkdir(file);
  window.setBounds({x: 180, y: 252, width: 376, height: 258});
  window.emit("moved");
  await delay(280);
  await rm(file, {recursive: true});
  await study("windowMode", "lesson");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {compactPos: {x: 180, y: 252}});
});

test("the startup setting registers this executable and can remove its own entry", async t => {
  const {study,loginCalls,execPath} = await launch(t);
  assert.equal((await study("startup")).enabled,false);
  assert.equal(loginCalls.length,0);
  assert.equal((await study("startup",true)).enabled,true);
  assert.equal(loginCalls[0].path,execPath);
  assert.deepEqual([...loginCalls[0].args],["--folio-login"]);
  assert.equal((await study("startup",false)).enabled,false);
  assert.equal(loginCalls[1].name,loginCalls[0].name);
  await assert.rejects(study("startup","true"),/设置无效/);
});

test("starting at Windows sign-in stays in the tray until a manual launch", async t => {
  const session = await launch(t,["--folio-login"]);
  assert.equal(session.window.visible,false);
  const tray = session.tray;
  assert.ok(tray);
  session.app.emit("second-instance",{},[session.execPath,"--folio-login"]);
  assert.equal(session.window.visible,false);
  session.app.emit("second-instance",{},[session.execPath]);
  assert.equal(session.window.visible,true);
  assert.equal(tray.destroyed,true);
});

test("macOS uses the native login item and Dock activation reopens the hidden window", async t => {
  const session = await launch(t, [], {platform:"darwin",login:true});
  assert.equal(session.window.visible,false);
  assert.ok(session.tray);
  session.app.emit("activate");
  assert.equal(session.window.visible,true);
  assert.equal(session.tray.destroyed,true);
  assert.equal((await session.study("startup",true)).enabled,true);
  assert.deepEqual({...session.loginCalls[0]},{openAtLogin:true});
  assert.equal((await session.study("startup",false)).enabled,false);
});

test("publishing a macOS helper keeps the paired path and existing files on a failed update", async t => {
  const root = await mkdtemp(join(tmpdir(), "folio-mac-helper-"));
  t.after(() => rm(root,{recursive:true,force:true}));
  const source = join(root,"browser-companion"), profile = join(root,"profile");
  await mkdir(source);
  await writeFile(join(source,"manifest.json"),"first");
  const installed = await publishMacCompanion(root,profile);
  assert.equal(await readFile(join(installed,"manifest.json"),"utf8"),"first");
  await assert.rejects(publishMacCompanion(join(root,"absent"),profile),{code:"ENOENT"});
  assert.equal(await readFile(join(installed,"manifest.json"),"utf8"),"first");
  await writeFile(join(source,"manifest.json"),"updated");
  const updates = await Promise.all([publishMacCompanion(root,profile),publishMacCompanion(root,profile)]);
  assert.deepEqual(updates,[installed,installed]);
  assert.equal(await readFile(join(installed,"manifest.json"),"utf8"),"updated");
});
