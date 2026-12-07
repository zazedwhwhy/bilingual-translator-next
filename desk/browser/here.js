export async function requestHere(route, clip) {
  const response = await chrome.runtime.sendMessage({ channel: "folio-here", route, clip });
  if (!response || response.error) throw Error(response?.error || "桌面学习库未响应。");
  return response.result;
}

export function kindFor(text) {
  if (/[.!?]$/.test(text) || text.split(/\s+/).length >= 9) return "句式";
  return text.includes(" ") ? "表达" : "词汇";
}
