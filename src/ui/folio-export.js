export async function collectEncounter(provider = "folio") {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:\/\//.test(tab.url || ""))
    throw Error("请在普通网页或 YouTube 播放页打开拾页。");
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [chrome.runtime.getURL("src/content/encounter.js"), provider],
    func: async (url, source) => {
      try {
        return { clip: (await import(url)).captureEncounter(source) };
      } catch (error) {
        return { error: error.message };
      }
    },
  });
  if (!frame?.result?.clip)
    throw Error(frame?.result?.error || "当前页面无法读取所选内容。");
  return frame.result.clip;
}
export function downloadEncounter(clip) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ format: "folio-encounter-1", ...clip })], {
      type: "application/json",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "拾页学习片段.folio";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
