import { localRequest } from "./rpc.js";
import { fluentReadPermission } from "./fluentread-permissions.js";

const websiteScripts = [
  {id:"folio-fluentread", file:"fluentread.js", setting:"folioFluentReadEnabled"},
  {id:"folio-selection-bubble", file:"selection-bubble.js", setting:"folioSelectionBubbleEnabled"},
];
let registration = Promise.resolve();

function syncWebsiteScripts() {
  const sync = registration.then(async () => {
    const permission = await chrome.permissions.contains(fluentReadPermission);
    const stored = await chrome.storage.local.get(["folioFluentReadPreference", "folioFluentReadEnabled", "folioSelectionBubble"]);
    const registered = await chrome.scripting.getRegisteredContentScripts({ids:websiteScripts.map(script => script.id)});
    const ids = new Set(registered.map(script => script.id));
    const fluent = stored.folioFluentReadPreference ?? stored.folioFluentReadEnabled ?? ids.has("folio-fluentread");
    const enabled = !!(permission && fluent);
    const bubble = permission && stored.folioSelectionBubble === true;
    await chrome.storage.local.set({folioFluentReadEnabled:enabled,folioSelectionBubbleEnabled:bubble});
    for (const script of websiteScripts) {
      const active = script.setting === "folioFluentReadEnabled" ? enabled : bubble;
      if (active && !ids.has(script.id)) {
        await chrome.scripting.registerContentScripts([{
          id:script.id,matches:fluentReadPermission.origins,js:[script.file],runAt:"document_idle",
        }]);
      } else if (!active && ids.has(script.id)) {
        await chrome.scripting.unregisterContentScripts({ids:[script.id]});
      }
    }
    return {enabled,bubble};
  });
  registration = sync.catch(() => {});
  return sync;
}

const restoreWebsiteScripts = () => syncWebsiteScripts().catch(console.error);
chrome.permissions.onAdded.addListener(restoreWebsiteScripts);
chrome.permissions.onRemoved.addListener(restoreWebsiteScripts);
chrome.runtime.onStartup.addListener(restoreWebsiteScripts);

async function openHere(tab) {
  if (!tab?.id || !/^https?:\/\//.test(tab.url || "")) return;
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [chrome.runtime.getURL("overlay.js")],
    func: async (url) => (await import(url)).openOverlay(),
  });
}
chrome.runtime.onInstalled.addListener(() => {
  restoreWebsiteScripts();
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
  "capture-split",
  "reencounter",
  "reencounter-credit",
  "reencounter-amend",
]);
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id === chrome.runtime.id && sender.url === chrome.runtime.getURL("popup.html") &&
      msg?.channel === "folio-fluentread-settings") {
    syncWebsiteScripts().then(reply, (error) => reply({ error: error.message }));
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
