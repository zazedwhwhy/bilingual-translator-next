export const defaultCaptureShortcut = "CommandOrControl+Shift+D";

const modifiers = new Map([
  ["cmdorctrl", "CommandOrControl"], ["commandorcontrol", "CommandOrControl"],
  ["cmd", "Command"], ["command", "Command"], ["ctrl", "Control"], ["control", "Control"],
  ["option", "Alt"], ["alt", "Alt"], ["shift", "Shift"], ["super", "Super"], ["meta", "Super"],
]);

export function captureShortcut(value: unknown) {
  const invalid = () => Error("快捷键需要 Command、Control 或 Alt 等修饰键与字母、数字或 F1–F24，例如 CommandOrControl+Shift+D。");
  if (typeof value !== "string" || value.length > 80) throw invalid();
  const parts = value.split("+").map(part => part.trim());
  const key = parts.pop()?.toUpperCase();
  const keys = parts.map(part => modifiers.get(part.toLowerCase()));
  if (!key || !/^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4]))$/.test(key) ||
      keys.some(key => !key) || new Set(keys).size !== keys.length ||
      !keys.some(key => key !== "Shift") ||
      (keys.includes("CommandOrControl") && (keys.includes("Control") || keys.includes("Command"))))
    throw invalid();
  return [...keys, key].join("+");
}

export function classifyCaptureText(value: unknown) {
  if (typeof value !== "string" || value.length > 2000 || /[\u0000-\u0008]|^\s*(?:[\w+.-]+:\/\/|[/\\]|[A-Za-z]:\\)/u.test(value))
    return null;
  const context = value.trim().replace(/\s+/gu, " ");
  const words = context.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g);
  if (!words?.length) return null;
  const term = context.replace(/^(?:["“‘])(.+)(?:["”’])$/u,"$1");
  const phrase = /^[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*(?: [A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*){0,4}$/u.test(term);
  const clause = /^(?:(?:I|you|he|she|it|we|they|this|that)\s+(?!of\b|and\b)|(?:is|are|was|were|do|does|did|can|could|should|will|would)\s+(?:I|you|he|she|it|we|they)\b)/iu.test(context);
  if (phrase && !clause) return {kind:"standalone" as const, term, context:term};
  if (words.length < 2 || !/[\p{L}]/u.test(context)) return null;
  return {kind:"sentence" as const, term:"", context};
}
