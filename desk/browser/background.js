import { localRequest } from "./rpc.js";
import { fluentReadPermission } from "./fluentread-permissions.js";

const fluentReadScriptId = "folio-fluentread";
let registration = Promise.resolve();

function syncFluentRead() {
  const sync = registration.then(async () => {
    const enabled = await chrome.permissions.contains(fluentReadPermission);
    const registered = (await chrome.scripting.getRegisteredContentScripts({ ids: [fluentReadScriptId] })).length > 0;
    if (enabled && !registered) {
      await chrome.scripting.registerContentScripts([{
        id: fluentReadScriptId,
        matches: fluentReadPermission.origins,
        js: ["fluentread.js"],
        runAt: "document_idle",
      }]);
    } else if (!enabled && registered) {
      await chrome.scripting.unregisterContentScripts({ ids: [fluentReadScriptId] });
    }
    await chrome.storage.local.set({ folioFluentReadEnabled: enabled });
    return enabled;
  });
  registration = sync.catch(() => {});
  return sync;
}

const restoreFluentRead = () => syncFluentRead().catch(console.error);
chrome.permissions.onAdded.addListener(restoreFluentRead);
chrome.permissions.onRemoved.addListener(restoreFluentRead);
chrome.runtime.onStartup.addListener(restoreFluentRead);

async function openHere(tab) {
  if (!tab?.id || !/^https?:\/\//.test(tab.url || "")) return;
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [chrome.runtime.getURL("overlay.js")],
    func: async (url) => (await import(url)).openOverlay(),
  });
}
chrome.runtime.onInstalled.addListener(() => {
  restoreFluentRead();
  chrome.contextMenus.create({
    id: "folio-here",
    title: "在这里用拾页学习",
    contexts: ["selection", "page", "link", "video"],
  });
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "folio-here") openHere(tab).catch(console.error);
});
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === "study-here")
    await openHere(
      tab ||
        (await chrome.tabs.query({ active: true, currentWindow: true }))[0],
    );
});
const routes = new Set([
  "probe",
  "history",
  "meaning",
  "meaning-exposure",
  "explain",
  "translate",
  "save",
  "capture-details",
  "capture-edit",
  "reencounter",
  "reencounter-credit",
  "reencounter-amend",
]);
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id === chrome.runtime.id && sender.url === chrome.runtime.getURL("popup.html") &&
      msg?.channel === "folio-fluentread-settings") {
    syncFluentRead().then((enabled) => reply({ enabled }), (error) => reply({ error: error.message }));
    return true;
  }
  if (
    sender.id !== chrome.runtime.id ||
    !sender.tab ||
    sender.frameId !== 0 ||
    msg?.channel !== "folio-here" ||
    !routes.has(msg.route)
  )
    return false;
  (async () => {
    const { folioPair } = await chrome.storage.local.get("folioPair");
    return localRequest(msg.route, msg.clip, folioPair);
  })().then(
    (result) => reply({ result }),
    (error) => reply({ error: error.message }),
  );
  return true;
});
