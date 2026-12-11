export type FillProgress = {
  total: number;
  processed: number;
  filled: number;
  remaining: number;
  cancelled: boolean;
};

type FillSources<T> = {
  offline: (item: T) => Promise<string>;
  translate?: (item: T) => Promise<string>;
  contextual?: (item: T) => Promise<string>;
  save: (item: T, meaning: string) => Promise<boolean>;
};

export async function fillPendingMeanings<T>(
  items: T[], sources: FillSources<T>, signal: AbortSignal,
  progress?: (state: FillProgress) => void,
) {
  let processed = 0, filled = 0;
  const state = () => ({
    total: items.length, processed, filled, remaining: items.length - filled, cancelled: signal.aborted,
  });
  for (const item of items) {
    if (signal.aborted) break;
    for (const lookup of [sources.offline, sources.translate, sources.contextual]) {
      if (!lookup || signal.aborted) continue;
      const meaning = await lookup(item).catch(() => "");
      if (signal.aborted) break;
      if (!meaning.trim()) continue;
      if (await sources.save(item, meaning.trim()).catch(() => false)) {
        filled++;
        break;
      }
    }
    if (signal.aborted) break;
    processed++;
    progress?.(state());
  }
  return state();
}
