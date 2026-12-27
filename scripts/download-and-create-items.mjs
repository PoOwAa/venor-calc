import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withWiki } from "./wiki.mjs";

const rootDir = path.resolve(import.meta.dirname, "..");
const rawOutputDir = path.join(rootDir, "data");
const itemsJsonPath = path.join(rawOutputDir, "items.json");
const byTypeOutputDir = path.join(rootDir, "src", "data", "items", "byType");
const itemsIndexPath = path.join(rootDir, "src", "data", "items.ts");

function createTypeFileContent(typeName, items) {
  return `import type { Item } from "../../../types/domain";

export const ${typeName}Items: Item[] = ${JSON.stringify(items, null, 2)};
`;
}

function createItemsIndexContent(typeNames) {
  const imports = typeNames
    .map(
      (typeName) =>
        `import { ${typeName}Items } from "./items/byType/${typeName}";`,
    )
    .join("\n");

  const itemSpreads = typeNames
    .map((typeName) => `  ...${typeName}Items,`)
    .join("\n");

  return `import type { Item } from "../types/domain";
${imports}

export const items: Item[] = [
${itemSpreads}
];

export const itemById = Object.fromEntries(items.map((item) => [item.vnum, item]));
`;
}

async function writeItemsByType(items) {
  const itemsByType = new Map();

  for (const item of items) {
    const typeName = item.type;
    const currentItems = itemsByType.get(typeName) ?? [];
    currentItems.push(item);
    itemsByType.set(typeName, currentItems);
  }

  const typeNames = Array.from(itemsByType.keys()).sort();

  await fs.rm(byTypeOutputDir, { recursive: true, force: true });
  await fs.mkdir(byTypeOutputDir, { recursive: true });

  await Promise.all(
    typeNames.map((typeName) => {
      const filePath = path.join(byTypeOutputDir, `${typeName}.ts`);
      const fileContent = createTypeFileContent(
        typeName,
        itemsByType.get(typeName),
      );
      return fs.writeFile(filePath, fileContent);
    }),
  );

  await fs.writeFile(itemsIndexPath, createItemsIndexContent(typeNames));

  console.log(
    `Regenerated ${typeNames.length} item type files in ${byTypeOutputDir}`,
  );
}

export function validateItems(items) {
  if (
    !Array.isArray(items) ||
    !items.length ||
    !items.every(
      (item) =>
        Number.isInteger(item?.vnum) &&
        typeof item.name === "string" &&
        typeof item.locale_name === "string" &&
        typeof item.type === "string" &&
        /^ITEM_\w+$/.test(item.type),
    )
  ) {
    throw new TypeError("Expected a non-empty list of wiki items with valid types");
  }
}

export async function generateItems(items) {
  validateItems(items);
  await fs.mkdir(rawOutputDir, { recursive: true });
  await fs.writeFile(itemsJsonPath, JSON.stringify(items, null, 2));

  console.log(`Downloaded ${items.length} items to ${itemsJsonPath}`);

  await writeItemsByType(items);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await withWiki(["items"], ({ items }) => generateItems(items));
}
