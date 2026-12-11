const part = /^(n|v|vt|vi|a|adj|ad|adv|prep|conj|pron|num|art|det|aux|int|interj|abbr|phr)\.\s*/i;

function shortGloss(values: string[], limit: number) {
  const gloss = values.join("，");
  if (gloss.length <= limit) return gloss;
  const room = gloss.slice(0, limit - 1);
  const boundary = room.lastIndexOf("，");
  return (boundary > 0 ? room.slice(0, boundary) : room) + "…";
}

export function cleanDictionaryMeaning(raw: string) {
  const groups = new Map<string, Set<string>>();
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
    if (!groups.has(current)) groups.set(current, new Set());
    words.forEach(word => groups.get(current)!.add(word));
  }
  const entries = [...groups].filter(([, values]) => values.size);
  return {
    summary: shortGloss([...(entries[0]?.[1] ?? [])], 26),
    senses: entries.slice(0, 6).map(([pos, values]) => (pos ? pos + ". " : "") + shortGloss([...values], 34)),
    full: raw,
  };
}
