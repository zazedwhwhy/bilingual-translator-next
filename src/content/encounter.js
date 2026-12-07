import { allowed } from "./learning-context.js";
import { textOf } from "./extractor.js";
import { sourceLink, videoId } from "../learning/encounter.js";
import { capturePluginPair, sourceText } from "./plugin-pair.js";

const cueText = cue => cue.getCueAsHTML?.().textContent?.trim().replace(/\s+/g," ") || "";
const endsSentence = text => /[.!?]["'”’)]*$/.test(text);

export function contiguousCaption(track) {
  const active = [...(track?.activeCues || [])];
  if (!active.length) return;
  const current = active.map(cueText).filter(Boolean).join(" ");
  if (!current) return;
  const all = [...(track.cues || [])];
  let start = all.indexOf(active[0]), end = all.indexOf(active.at(-1));
  if (start < 0 || end < start) return {text:current};
  const close = (before, after) => after.startTime - before.endTime <= 1.5;
  while (start > 0 && end - start < 5 && close(all[start-1],all[start]) &&
    cueText(all[start-1]) && !endsSentence(cueText(all[start-1]))) start--;
  while (end + 1 < all.length && end - start < 5 && close(all[end],all[end+1]) &&
    cueText(all[end+1]) && !endsSentence(cueText(all[end]))) end++;
  const clips = all.slice(start,end+1);
  const text = clips.map(cueText).filter(Boolean).join(" ");
  const startTime = clips[0].startTime, endTime = clips.at(-1).endTime;
  if (text.length > 2000 || !Number.isFinite(startTime) || !Number.isFinite(endTime) || startTime < 0 ||
      endTime <= startTime || !endsSentence(text)) return {text:current};
  return {text,videoRange:{start:startTime,end:endTime}};
}

export function captureEncounter(provider = "folio") {
  if (provider !== "folio") return capturePluginPair(provider);
  const title = document.title.trim().slice(0, 500);
  const video = videoId(location.href);
  if (!video && !getSelection()?.toString().trim()) {
    const players = [...document.querySelectorAll("video")].filter(
      (v) => v.getClientRects().length && v.readyState >= 1,
    );
    const media = players.find((v) => !v.paused) || players[0];
    if (media) {
      const track = [...media.textTracks].find(
        (t) =>
          ["subtitles", "captions"].includes(t.kind) &&
          t.mode === "showing" &&
          t.activeCues?.length,
      );
      const caption = contiguousCaption(track);
      const text = caption?.text || "";
      if (!text || text.length > 2000)
        throw Error("当前视频没有可读字幕。可以选取网页文字，或手动粘贴原句。");
      return {
        title,
        url:
          sourceLink(location.href).split("#")[0] +
          "#t=" +
          Math.floor(caption.videoRange?.start ?? media.currentTime),
        context: text,
        text: text.length <= 600 ? text : "",
        type: "video",
        ...(caption.videoRange ? {videoRange:caption.videoRange} : {}),
      };
    }
  }
  if (video) {
    const players = [...document.querySelectorAll("#movie_player")].filter(
      (e) => e.getClientRects().length,
    );
    const player =
      players.find((e) => !e.querySelector("video")?.paused) || players[0];
    const media = player?.querySelector("video");
    if (
      !media ||
      media.readyState < 1 ||
      player.classList.contains("ad-showing")
    )
      throw Error("请在视频正文播放时读取当前字幕。");
    const owner = player.closest("[video-id]")?.getAttribute("video-id");
    if (owner && owner !== video)
      throw Error("视频正在切换，请等画面就绪后再取字幕。");
    const visible = (e) =>
      e.getClientRects().length &&
      getComputedStyle(e).visibility === "visible" &&
      getComputedStyle(e).display !== "none";
    const original = player.querySelector(".bt-next-subtitle-text");
    let text = original && visible(original) ? original.textContent.trim() : "";
    const track = [...media.textTracks].find(
      item => item.mode === "showing" && ["subtitles", "captions"].includes(item.kind) && item.activeCues?.length,
    );
    const caption = contiguousCaption(track);
    if (!text)
      text = [...player.querySelectorAll(".ytp-caption-segment")]
        .filter(visible)
        .map((e) => e.textContent)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
    const timingMatches = caption && (!text || caption.text.includes(text.replace(/\s+/g," ")));
    if (timingMatches) text = caption.text;
    const videoRange = timingMatches ? caption.videoRange : undefined;
    if (!text)
      throw Error(
        "这一刻没有可读字幕。请在 YouTube 打开英文字幕，播放到想学的句子，再点「重新取句」。",
      );
    if (text.length > 2000 || !Number.isFinite(media.currentTime))
      throw Error("当前字幕过长或时间点不可用。");
    return {
      title,
      url:
        "https://www.youtube.com/watch?v=" +
        video +
        "&t=" +
        Math.floor(videoRange?.start ?? media.currentTime) +
        "s",
      context: text,
      text: text.length <= 600 ? text : "",
      type: "video",
      ...(videoRange ? {videoRange} : {}),
    };
  }
  const selection = getSelection();
  return captureWebRange(selection?.rangeCount ? selection.getRangeAt(0) : null);
}

export function captureWebRange(range) {
  if (!range || range.collapsed)
    throw Error("先在网页正文选中想学的一个词、一段表达或一句话，再打开拾页。");
  const parent = (n) => (n.nodeType === 1 ? n : n.parentElement);
  const start = parent(range.startContainer),
    end = parent(range.endContainer);
  const block = start?.closest("p,li,blockquote,figcaption,h1,h2,h3,td,div");
  if (
    !block ||
    !block.isConnected ||
    !block.contains(end) ||
    !allowed(block) ||
    !allowed(start) ||
    !allowed(end)
  )
    throw Error("请在同一段可见正文中划选，避开编辑框或表单。");
  const term = range.toString().trim(),
    para = textOf(block);
  if (!term || term.length > 600 || !para.includes(term))
    throw Error("无法定位选区，请重新选取较短的原文。");
  const prefix = range.cloneRange();
  prefix.selectNodeContents(block);
  prefix.setEnd(range.startContainer, range.startOffset);
  const near = prefix.toString().length;
  const offsets = [
    ...para.matchAll(
      new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"),
    ),
  ].map((m) => m.index);
  const offset = offsets.reduce((best, i) =>
    Math.abs(i - near) < Math.abs(best - near) ? i : best,
  );
  return webClip(para, term, offset);
}

const xPost = 'article[data-testid="tweet"]';
const xArticle = 'article[data-testid="twitterArticleReadView"]';

// X long articles have read-only Draft.js paragraphs inside the permalink's post.
function xPostBlocks(post) {
  const articles = [...post.querySelectorAll(xArticle)].filter(view => view.closest(xPost) === post);
  if (articles.length) {
    if (articles.length !== 1) return [];
    const [view] = articles;
    const bodies = [...view.querySelectorAll('[data-testid="longformRichTextComponent"][contenteditable="false"]')]
      .filter(body => body.closest(xArticle) === view);
    if (bodies.length !== 1) return [];
    return [...bodies[0].querySelectorAll('[data-block="true"]')]
      .filter(block => block.closest(xArticle) === view && allowed(block));
  }
  const bodies = [...post.querySelectorAll('[data-testid="tweetText"]')].filter(body =>
    body.closest("article") === post && allowed(body));
  return bodies.length === 1 ? bodies : [];
}

// Only use a unique visible occurrence in the post identified by its own permalink.
export function captureXPostWord(word) {
  const page = new URL(location.href);
  const host = /^(?:www\.|mobile\.)?(?:x|twitter)\.com$/i;
  const path = /^\/[^/]+\/status\/(\d+)(?:\/|$)/;
  const id = host.test(page.hostname) && page.pathname.match(path)?.[1];
  if (!id || !/^[a-z]+(?:[-'’][a-z]+)*$/i.test(word) || word.length > 100) return;
  const posts = new Set();
  for (const time of document.querySelectorAll("article time")) {
    const link = time.closest('a[href*="/status/"]');
    const article = time.closest(xPost) || time.closest("article");
    if (!link || !article) continue;
    const address = new URL(link.href, page);
    if (host.test(address.hostname) && address.pathname.match(path)?.[1] === id) posts.add(article);
  }
  if (posts.size !== 1) return;
  const [post] = posts;
  const needle = word.replace(/[’']/g, "['’]");
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])${needle}(?![\\p{L}\\p{N}_])`, "giu");
  let found;
  for (const block of xPostBlocks(post)) {
    const para = sourceText(block);
    for (const match of para.matchAll(pattern)) {
      if (found) return;
      found = {para, term:match[0], offset:match.index};
    }
  }
  if (found) return webClip(found.para, found.term, found.offset);
}

function webClip(para, term, offset) {
  const sentences = [
    ...new Intl.Segmenter("en", { granularity: "sentence" }).segment(para),
  ];
  const position = sentences.findIndex(
    (s) =>
      s.index <= offset && s.index + s.segment.length >= offset + term.length,
  );
  const sentence = sentences[position];
  const left = Math.max(0, offset - Math.floor((2000 - term.length) / 2));
  const context =
    sentence && sentence.segment.length <= 2000
      ? sentence.segment.trim()
      : para.slice(left, left + 2000).trim();
  const previous = sentences[position-1]?.segment.trim();
  const next = position >= 0 ? sentences[position+1]?.segment.trim() : undefined;
  const pointsBack = /^(?:it|they|he|she|this|that|these|those|then|therefore|however)\b/i.test(context);
  const defines = text => text && text.length <= 2000 && /\b(?:means?|is defined as|refers? to|in other words|that is)\b/i.test(text) &&
    text.toLowerCase().includes(term.toLowerCase());
  return {
    title: document.title.trim().slice(0, 500),
    url: sourceLink(location.href),
    context,
    text: term,
    type: "web",
    ...(!sentence || sentence.segment.length > 2000 ? {contextStatus:"incomplete"} : {}),
    ...((pointsBack || defines(previous)) && previous && previous.length <= 2000 ? {contextBefore:previous} : {}),
    ...(defines(previous) ? {contextBeforeHint:true} : {}),
    ...(defines(next) ? {contextAfter:next,contextAfterHint:true} : {}),
  };
}
