import { withWiki } from "./wiki.mjs";
import { generateItems, validateItems } from "./download-and-create-items.mjs";
import { generateShops, validateShops } from "./download-and-create-shops.mjs";
import { generateIcons } from "./download-icons.mjs";

await withWiki(["items", "shops", "icons"], async ({ items, shops, icons }, getIcon) => {
  // Finish all network requests before replacing the previous data.
  validateItems(items);
  validateShops(shops);
  await generateIcons(icons, getIcon);
  await generateItems(items);
  await generateShops(shops);
});
