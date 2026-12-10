import { build } from "esbuild";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(here, "../dist/folio-app");
const { version } = JSON.parse(await readFile(path.join(here, "package.json"), "utf8"));
await mkdir(out, { recursive: true });
for (const [name, platform, format, extension] of [
  ["main", "node", "cjs", "cjs"],
  ["preload", "node", "cjs", "cjs"],
  ["renderer", "browser", "iife", "js"],
]) {
  await build({
    entryPoints: [path.join(here, "app", name + ".ts")],
    outfile: path.join(out, name + "." + extension),
    bundle: true,
    platform,
    format,
    external: ["electron"],
    target: "es2022",
    legalComments: "eof",
  });
}
for (const file of ["index.html", "desk.css", "paper-grain.svg", "icon.png", "tray.png"])
  await cp(path.join(here, "app", file), path.join(out, file));
await writeFile(
  path.join(out, "package.json"),
  JSON.stringify({
    name: "folio-reading-desk",
    productName: "拾页",
    version,
    main: "main.cjs",
  }),
);
const companion = path.join(out, "browser-companion");
await cp(path.join(here, "browser"), companion, { recursive: true });
for (const file of [
  "content/extractor.js",
  "content/encounter.js",
  "content/plugin-pair.js",
  "learning/encounter.js",
  "content/learning-context.js",
  "ui/folio-export.js",
]) {
  const dest = path.join(companion, "src", file);
  await mkdir(path.dirname(dest), { recursive: true });
  await cp(path.join(here, "../src", file), dest);
}
await cp(path.join(here, "../LICENSE"), path.join(companion, "LICENSE"));
for (const file of ["dictionary.json.gz", "LICENSE-ECDICT.txt"])
  await cp(path.join(here, "data", file), path.join(out, file));
console.log(out);
