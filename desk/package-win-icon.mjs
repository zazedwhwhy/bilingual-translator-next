import { readFile, writeFile } from "node:fs/promises";
import * as resedit from "resedit";

const file = process.argv[2];
// Updating a copied runtime's resources invalidates any signature on that copy.
const executable = resedit.NtExecutable.from(await readFile(file), { ignoreCert: true });
const resources = resedit.NtExecutableResource.from(executable);
const icon = resedit.Data.IconFile.from(await readFile(new URL("./app/icon.ico", import.meta.url)));
const bitmaps = icon.icons.map(({ data }) => data);

// Replace Electron's primary icon for every language entry used by Explorer.
const groups = resedit.Resource.IconGroupEntry.fromEntries(resources.entries).filter(group => group.id === 1);
for (const language of new Set(groups.length ? groups.map(group => group.lang) : [1033])) {
  resedit.Resource.IconGroupEntry.replaceIconsForResource(resources.entries, 1, language, bitmaps);
}
resources.outputResource(executable);
await writeFile(file, Buffer.from(executable.generate()));
