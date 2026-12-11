import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { captureShortcut, defaultCaptureShortcut } from "./quick-capture.ts";

export type CaptureOptions = { shortcut: string; enabled: boolean; refine: boolean };
type Refinement = { before: string; after: string };
type CaptureSettings = CaptureOptions & { notes: Record<string, Refinement> };

export function captureSettings(file: string) {
  const defaults: CaptureSettings = { shortcut: defaultCaptureShortcut, enabled: true, refine: true, notes: {} };
  let current = defaults;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    current = {
      shortcut: captureShortcut(raw.shortcut),
      enabled: typeof raw.enabled === "boolean" ? raw.enabled : defaults.enabled,
      refine: typeof raw.refine === "boolean" ? raw.refine : defaults.refine,
      notes: raw.notes && typeof raw.notes === "object" && !Array.isArray(raw.notes) ? raw.notes : {},
    };
  } catch { /* A missing or unreadable settings file uses defaults. */ }
  return {
    read: () => current,
    write(next: CaptureSettings) {
      writeFileSync(file + ".tmp", JSON.stringify(next), { mode: 0o600 });
      renameSync(file + ".tmp", file);
      current = next;
    },
  };
}
