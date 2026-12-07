import { cp, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { join } from "node:path";

// Chrome derives an unpacked extension's identity from its directory. Keep it
// outside the signed app so browser metadata and app upgrades can coexist.
async function publish(resources: string, profile: string) {
  const name = "browser-companion";
  const destination = join(profile, name);
  await mkdir(profile, {recursive:true});
  const work = await mkdtemp(join(profile, ".companion-"));
  const next = join(work, "next");
  const previous = join(work, "previous");
  let hasPrevious = false;
  try {
    await cp(join(resources, name), next, {recursive:true});
    try {
      await rename(destination, previous);
      hasPrevious = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    await rename(next, destination);
  } catch (error) {
    if (hasPrevious) await rename(previous, destination);
    await rm(work, {recursive:true, force:true});
    throw error;
  }
  await rm(work, {recursive:true, force:true});
  return destination;
}

let publishing: Promise<string> | undefined;
export function publishMacCompanion(resources: string, profile: string) {
  publishing ??= publish(resources, profile).finally(() => { publishing = undefined; });
  return publishing;
}
