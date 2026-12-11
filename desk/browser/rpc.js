import { fluentReadPermission } from "./fluentread-permissions.js";

const protocol = 3;
const updateDesktop = "请更新拾页桌面端，再使用随包浏览器助手。";

export class DesktopUnavailable extends Error {}

export async function localRequest(route, payload, token) {
  if (!token) throw Error("请打开拾页桌面端，在浏览器扩展中完成配对。");
  const [allowed, settings] = await Promise.all([
    chrome.permissions.contains(fluentReadPermission),
    chrome.storage.local.get(["folioFluentReadPreference","folioFluentReadEnabled"]),
  ]);
  const assistant = {
    version: chrome.runtime.getManifest().version,
    protocol,
    fluentReadEnabled: allowed && !!(settings.folioFluentReadPreference ?? settings.folioFluentReadEnabled),
  };
  const path = route === "save" ? "capture" : route;
  let response;
  try {
    response = await fetch("http://127.0.0.1:43179/" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify({ ...payload, assistant }),
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(32000),
    });
  } catch (e) {
    throw new DesktopUnavailable(
      e.name === "TimeoutError"
        ? "桌面响应超时，请重试。"
        : "桌面学习库未连接。请打开拾页并检查配对。",
      { cause: e },
    );
  }
  const data = await response.json();
  if (!response.ok) {
    if ((route === "save" || route.startsWith("capture-") || route.startsWith("reencounter")) &&
        (response.status === 404 || data.error === "未知学习操作。"))
      throw Error(updateDesktop);
    throw Error(data.error || "学习操作失败。");
  }
  if (route === "ping") {
    if (data.result?.protocol > protocol)
      throw Error("请重新加载本版拾页桌面端随包提供的浏览器助手。");
    if (data.result?.protocol !== protocol || typeof data.result.desktopVersion !== "string" || !data.result.desktopVersion.trim())
      throw Error(updateDesktop);
  }
  return data.result;
}
