import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Arch, build, Platform } from "electron-builder";

if (process.platform !== "darwin") throw new Error("请在 macOS 上构建拾页安装包。");
const desk = fileURLToPath(new URL(".", import.meta.url));
const output = path.resolve(desk, "../dist/macos");
await mkdir(output, { recursive: true });
const stagingRoot = path.join(desk, ".tmp");
await mkdir(stagingRoot, { recursive: true });
const stage = await mkdtemp(path.join(stagingRoot, "mac-"));
try {
  execFileSync(process.execPath, [path.join(desk, "build.mjs"), stage], { stdio: "inherit" });
  await copyFile(path.join(desk, "../LICENSE"), path.join(stage, "LICENSE"));
  await build({
    projectDir: desk,
    targets: Platform.MAC.createTarget("dmg", Arch.universal),
    publish: "never",
    config: {
      appId: "top.rainhollow.folio",
      productName: "拾页",
      directories: { app: stage, output },
      files: ["**/*", "!browser-companion/**"],
      extraResources: [{ from: path.join(stage, "browser-companion"), to: "browser-companion" }],
      npmRebuild: false,
      mac: {
        category: "public.app-category.education",
        icon: path.join(desk, "app/book.svg"),
        identity: "-",
        hardenedRuntime: false,
        notarize: false,
        artifactName: "Folio-Learn-${version}-macOS-${arch}.${ext}",
      },
    },
  });
} finally {
  await rm(stage, { recursive: true, force: true });
}
