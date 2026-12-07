export function sourceLink(value = "") {
  if (!value) return "";
  const u = new URL(value);
  if (!["https:", "http:"].includes(u.protocol))
    throw Error("来源必须是网页或视频链接。");
  const video = videoId(u.href);
  if (!video) {
    const ids = new URLSearchParams();
    for (const key of ["id", "p", "page_id", "threadid", "story_id"]) {
      const value = u.searchParams.get(key);
      if (value && /^\d{1,18}$/.test(value)) ids.set(key, value);
    }
    return (
      u.origin +
      u.pathname +
      (ids.size ? "?" + ids : "") +
      (/^#t=\d{1,7}$/.test(u.hash) ? u.hash : "")
    );
  }
  const t = u.searchParams.get("t") || "0";
  if (!/^\d{1,7}s?$/.test(t)) throw Error("视频时间点无效。");
  return (
    "https://www.youtube.com/watch?v=" + video + "&t=" + parseInt(t, 10) + "s"
  );
}
export function videoId(value) {
  const u = new URL(value);
  const id = /^(www\.|m\.)?youtube\.com$/.test(u.hostname)
    ? u.pathname === "/watch"
      ? u.searchParams.get("v")
      : u.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1]
    : u.hostname === "youtu.be"
      ? u.pathname.slice(1)
      : "";
  return /^[A-Za-z0-9_-]{11}$/.test(id || "") ? id : "";
}
export function videoStamp(value) {
  const u = new URL(value);
  const raw = videoId(value)
    ? u.searchParams.get("t")
    : u.hash.match(/^#t=(\d+)$/)?.[1];
  if (!raw) return "";
  const seconds = parseInt(raw, 10);
  return (
    (videoId(value) ? "YouTube" : "视频") +
    " · " +
    Math.floor(seconds / 60) +
    ":" +
    String(seconds % 60).padStart(2, "0")
  );
}
export function pageTranslationFields(raw) {
  const pair = raw.pageTranslation;
  if (pair === undefined) return {};
  if (!pair || !["next", "fluentread"].includes(pair.provider) ||
      typeof pair.value !== "string" || !pair.value.trim() || pair.value.length > 12000)
    throw Error("插件译文格式无效。");
  return { pageTranslation: {provider: pair.provider, value: pair.value.trim()} };
}
export function translationLabel(provider) {
  return provider === "next" ? "双语阅读 Next" : "FluentRead";
}
export function sourceDetails(raw) {
  const detail = {};
  const sourceType = raw.sourceType ?? raw.type;
  if (["web", "video", "interface"].includes(sourceType)) detail.sourceType = sourceType;
  for (const field of ["contextBefore", "contextAfter"]) {
    if (raw[field] === undefined) continue;
    if (typeof raw[field] !== "string" || raw[field].length > 2000) throw Error("邻句格式无效。");
    if (raw[field].trim()) detail[field] = raw[field].trim();
    if (raw[`${field}Hint`] === true && detail[field]) detail[`${field}Hint`] = true;
  }
  if (raw.contextStatus === "incomplete") detail.contextStatus = "incomplete";
  if (raw.videoRange !== undefined) {
    const {start, end} = raw.videoRange || {};
    if (sourceType !== "video" || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > 9999999)
      throw Error("字幕起止时间无效。");
    detail.videoRange = {start,end};
  }
  if (raw.targetRanges !== undefined) {
    let previousEnd = -1;
    if (!Array.isArray(raw.targetRanges) || raw.targetRanges.length < 2 || raw.targetRanges.length > 8 ||
        !raw.targetRanges.every(range => {
          const {start,end} = range || {};
          if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start < previousEnd ||
              end <= start || end > raw.context.length || !raw.context.slice(start,end).trim()) return false;
          previousEnd = end;
          return true;
        })) throw Error("拆分搭配的位置无效。");
    detail.targetRanges = raw.targetRanges.map(({start,end}) => ({start,end}));
  }
  return detail;
}
export function validateEncounter(raw) {
  if (
    !raw ||
    typeof raw.text !== "string" ||
    !raw.text.trim() ||
    raw.text.length > 600 ||
    typeof raw.context !== "string" ||
    raw.context.length > 2000 ||
    (!raw.context.includes(raw.text.trim()) && raw.targetRanges === undefined) ||
    typeof raw.title !== "string" ||
    raw.title.length > 500 ||
    typeof raw.url !== "string" ||
    raw.url.length > 4096
  )
    throw Error("请选择原句中确实出现的词、表达或句式（最多 600 字符）。");
  return {
    text: raw.text.trim(),
    context: raw.context.trim(),
    title: raw.title.trim(),
    url: sourceLink(raw.url),
    ...pageTranslationFields(raw),
    ...sourceDetails({...raw,context:raw.context.trim()}),
  };
}
