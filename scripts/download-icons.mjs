import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { withWiki } from "./wiki.mjs";

const rootDir = path.resolve(import.meta.dirname, "..");
const manifestPath = path.join(rootDir, "data", "icon-manifest.json");
const outputDir = path.join(rootDir, "public", "items");

function iconFilename(bytes) {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 16) + ".png";
}

export async function generateIcons(manifest, getIcon) {
  const entries = Object.entries(manifest?.items ?? {});
  if (
    Array.isArray(manifest?.items) ||
    !entries.length ||
    !entries.every(([id, name]) =>
      /^\d+$/.test(id) && typeof name === "string" && /^[a-f0-9]{16}\.png$/.test(name),
    )
  ) {
    throw new TypeError("Expected a non-empty wiki icon map with PNG filenames");
  }

  await fs.mkdir(outputDir, { recursive: true });

  // One image can serve several items, and an existing ID can change icons.
  const images = new Map();
  const missing = [];
  for (const [id, name] of entries) {
    const file = path.join(outputDir, id + ".png");
    const bytes = await fs.readFile(file).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (bytes && iconFilename(bytes) === name) {
      images.set(name, bytes);
    } else {
      missing.push({ id, name, file });
    }
  }

  let downloaded = 0;
  for (const { id, name } of missing) {
    if (!images.has(name)) {
      if (downloaded) await sleep(250);
      const bytes = await getIcon(name);
      if (bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a" || iconFilename(bytes) !== name) {
        throw new Error("Invalid wiki icon for item " + id + ": " + name);
      }
      images.set(name, bytes);
      downloaded++;
    }
  }

  for (const { file, name } of missing) {
    await fs.writeFile(file, images.get(name));
  }

  await fs.mkdir(path.dirname(manifestPath), { recursive: true });
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  console.log({
    downloaded,
    reused: missing.length - downloaded,
    skipped: entries.length - missing.length,
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await withWiki(["icons"], ({ icons }, getIcon) => generateIcons(icons, getIcon));
}
