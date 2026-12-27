import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { collectWikiData } from "./wiki.mjs";

const origin = "https://wiki.venor2.hu";
const items = [{ vnum: 140, name: "Sword", locale_name: "Kard", type: "ITEM_WEAPON" }];
const shops = [{
  npc_vnum: 9001,
  npc_name: "Árus",
  offers: [{
    item_vnum: 140, count: 1, order: 1,
    prices: [{ price_type: 1, amount: 25, price_vnum: 0 }],
  }],
}];
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const filename = "431ced6916a2a21a.png";
const icons = { items: { 140: filename, "00141": filename } };

test("collects the three HU responses from one visit to NPC shops", async () => {
  const routes = new Map([
    [origin + "/api/items?locale=hu", items],
    [origin + "/api/shops?locale=hu", shops],
    [origin + "/api/icon-manifest", icons],
  ]);
  let status = 200;
  let contentType = "application/json";
  const waiting = new Map();
  const page = {
    waitForResponse(url) {
      return new Promise((resolve) => waiting.set(url, resolve));
    },
    async goto(url) {
      assert.equal(url, origin + "/npc-shops");
      assert.deepEqual(new Set(waiting.keys()), new Set(routes.keys()));
      for (const [url, resolve] of waiting) {
        resolve({
          url: () => url, status: () => status, ok: () => status === 200,
          request: () => ({ method: () => "GET" }),
          headers: () => ({ "content-type": contentType }),
          json: () => routes.get(url),
        });
      }
      waiting.clear();
      return { ok: () => true };
    },
  };
  const load = () => collectWikiData(page, ["items", "shops", "icons"]);
  assert.deepEqual(await load(), { items, shops, icons });
  status = 404;
  await assert.rejects(load(), /HTTP 404/);
  status = 200;
  contentType = "text/html";
  await assert.rejects(load(), /expected JSON/);
});

test("validates before overwriting files and downloads shared icons once", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "venor-generator-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(import.meta.dirname, join(root, "scripts"), { recursive: true });
  const load = (name) => import(pathToFileURL(join(root, "scripts", name + ".mjs")));
  const { generateItems } = await load("download-and-create-items");
  const { generateShops } = await load("download-and-create-shops");
  const { generateIcons } = await load("download-icons");
  await generateItems(items);
  await generateShops(shops);
  let downloads = 0;
  const getIcon = async (name) => {
    assert.equal(name, filename);
    downloads++;
    return png;
  };
  await generateIcons(icons, getIcon);
  await generateIcons(icons, getIcon);
  assert.equal(downloads, 1);
  await assert.rejects(generateItems([]));
  await assert.rejects(generateItems([{ ...items[0], type: "../bad" }]));
  await assert.rejects(generateShops([{}]));
  const invalid = structuredClone(shops);
  invalid[0].offers[0].prices = [null];
  await assert.rejects(generateShops(invalid));
  await assert.rejects(generateIcons({ items: {} }, getIcon));
  await assert.rejects(generateIcons({ items: { 140: "0000000000000000.png" } }, async () => png));
  const read = (file) => readFile(join(root, file), "utf8");
  assert.deepEqual(JSON.parse(await read("data/items.json")), items);
  assert.deepEqual(JSON.parse(await read("data/shops.json")), shops);
  assert.deepEqual(JSON.parse(await read("data/icon-manifest.json")), icons);
  assert.match(await read("src/data/items/byType/ITEM_WEAPON.ts"), /"locale_name": "Kard"/);
  assert.match(await read("src/data/vendors/arus-9001.ts"), /"goldCost": 25/);
  for (const id of Object.keys(icons.items)) {
    assert.deepEqual(await readFile(join(root, "public/items", id + ".png")), png);
  }
});
