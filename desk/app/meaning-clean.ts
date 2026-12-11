const part = /^(n|v|vt|vi|a|adj|ad|adv|prep|conj|pron|num|art|det|aux|int|interj|abbr|phr)\.\s*/i;

function shortGloss(values: string[], limit: number) {
  const gloss = values.join("，");
  if (gloss.length <= limit) return gloss;
  const room = gloss.slice(0, limit - 1);
  const boundary = room.lastIndexOf("，");
  return (boundary > 0 ? room.slice(0, boundary) : room) + "…";
}

export function cleanDictionaryMeaning(raw: string) {
  const seen = new Map<string, Set<string>>();
  const entries: {pos:string; words:string[]}[] = [];
  let current = "";
  for (const line of raw.replace(/\\n/g, "\n").split(/\r?\n|[;；]/u)) {
    const tagged = line.trim().match(part);
    if (tagged) {
      const label = tagged[1].toLowerCase();
      current = label === "a" ? "adj" : label === "ad" ? "adv" : label;
    }
    const value = line.trim().slice(tagged?.[0].length ?? 0)
      .replace(/^(?:\s*(?:\[[^\]]{1,15}\]|【[^】]{1,15}】|\((?:罕|旧|俚|口|古|方)\)|（(?:罕|旧|俚|口|古|方)）))+/u, "")
      .trim();
    if (!value || (!tagged && /^(?:[a-z'-]+\s*的|DOS内部命令)/i.test(value))) continue;
    const words = value.split(/[,，、]/u).map(item => item.trim().replace(/[。.!！]+$/u, "")).filter(Boolean);
    const prior = seen.get(current) ?? new Set<string>();
    const fresh = [...new Set(words)].filter(word => !prior.has(word));
    fresh.forEach(word => prior.add(word));
    seen.set(current,prior);
    if (fresh.length) entries.push({pos:current,words:fresh});
  }
  return {
    summary: shortGloss(entries[0]?.words ?? [], 26),
    senses: entries.slice(0, 6).map(({pos,words}) => (pos ? pos + ". " : "") + shortGloss(words, 34)),
    full: raw,
  };
}
