import { createHash } from "node:crypto";
import { readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { LearningStore, migrateFolioLibrary, validateFolioLibrary } from "../../src/learning/store.js";

export function desktopStore(folder: string) {
  const file = join(folder, "learning.json");
  let ready: Promise<void> | undefined;
  let migration: { backupPath: string; kept: number; needsReview: number } | undefined;

  async function source() {
    try {
      return await readFile(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  }

  async function upgrade() {
    const raw = await source();
    if (raw === undefined) return;
    const old = JSON.parse(raw.toString("utf8"));
    if (old?.version !== 1 && !(old?.version === 2 && (old.revision === undefined || old.revision === 1))) return;
    const digest = createHash("sha256").update(raw).digest("hex");
    const backupPath = join(folder, `learning-v${old.version}-${digest.slice(0, 16)}.json`);
    try {
      await writeFile(backupPath, raw, { flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (!(await readFile(backupPath)).equals(raw)) throw Error("旧学习库备份内容不一致，请保留原文件。");
    }
    const next = old.version === 1 ? migrateFolioLibrary(old) : validateFolioLibrary(old);
    await writeFile(file + ".tmp", JSON.stringify(next), "utf8");
    validateFolioLibrary(JSON.parse(await readFile(file + ".tmp", "utf8")));
    await rename(file + ".tmp", file);
    migration = { backupPath, kept: next.records.length, needsReview: next.legacyRecords.length };
  }

  const library = new LearningStore({
    get: async (key: string) => {
      ready ??= upgrade().catch(error => { ready = undefined; throw error; });
      await ready;
      const raw = await source();
      return raw === undefined ? {} : { [key]: JSON.parse(raw.toString("utf8")) };
    },
    set: async (update: Record<string, unknown>) => {
      await writeFile(
        file + ".tmp",
        JSON.stringify(update.englishLearningV1),
        "utf8",
      );
      await rename(file + ".tmp", file);
    },
  }, true);
  return Object.assign(library, { migrationStatus: () => migration });
}
