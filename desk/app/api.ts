export function ipcErrorMessage(error:unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']+': Error: /, "");
}

export type Provider = "deepseek" | "openai";
export type StartupStatus = {available: boolean; enabled: boolean};
export type MeaningPreview = { meaning: string; base?: string; senses?: string[]; fullMeaning?: string; from?: string; senseId?: string };
export type Connection = { provider: Provider; model: string; secret: string };
export type Query = {
  surface?: "interface";
  kind: "paragraph" | "expression" | "captureMeaning" | "captureExample";
  text: string;
  context: string;
};
export interface Bridge {
  readonly mac: boolean;
  readonly reviewCards?: true;
  study(command: string, payload?: unknown): Promise<any>;
  changes(listener: () => void): void;
  startDaily(listener: () => void): void;
  quickCapture(listener: () => void): void;
  lookup(text: string): Promise<(MeaningPreview & {base: string}) | null>;
  connect(c: Connection): Promise<void>;
  status(): Promise<{ provider: Provider; model: string } | null>;
  disconnect(): Promise<void>;
  assist(q: Query): Promise<string>;
  clipboard(): Promise<string>;
  browserFolder(): Promise<void>;
}
declare global {
  interface Window {
    folio: Bridge;
  }
}
