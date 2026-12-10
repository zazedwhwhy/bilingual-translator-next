import { readFile, writeFile } from "node:fs/promises";
import * as resedit from "resedit";

const file = process.argv[2];
const executable = resedit.NtExecutable.from(await readFile(file));
const resources = resedit.NtExecutableResource.from(executable);
const icon = await readFile(new URL("./app/icon.png", import.meta.url));
const tray = await readFile(new URL("./app/tray.png", import.meta.url));
const icons = [
  resedit.Data.RawIconItem.from(tray, 64, 64, 32),
  resedit.Data.RawIconItem.from(icon, 256, 256, 32),
];

// Replace Electron's primary icon for every language entry used by Explorer.
const groups = resedit.Resource.IconGroupEntry.fromEntries(resources.entries).filter(group => group.id === 1);
for (const language of new Set(groups.length ? groups.map(group => group.lang) : [1033])) {
  resedit.Resource.IconGroupEntry.replaceIconsForResource(resources.entries, 1, language, icons);
}
resources.outputResource(executable);
await writeFile(file, Buffer.from(executable.generate()));
