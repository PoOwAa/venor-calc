const wiki = "https://wiki.venor2.hu";
const endpoints = {
  items: "/api/items?locale=hu",
  shops: "/api/shops?locale=hu",
  icons: "/api/icon-manifest",
};

function checkResponse(response) {
  if (!response) throw new Error("Missing wiki response");
  if (!response.ok()) {
    throw new Error(`GET ${response.url()}: HTTP ${response.status()}`);
  }
  return response;
}

async function readJson(page, path) {
  const response = checkResponse(await page.waitForResponse(wiki + path));
  const type = response.headers()["content-type"];
  if (!type?.includes("application/json")) {
    throw new TypeError(`GET ${path}: expected JSON but received ${type}`);
  }
  console.log(response.request().method(), response.url(), response.status());
  return response.json();
}

export async function collectWikiData(page, targets) {
  // Register listeners before navigation so even the first response is captured.
  const responses = targets.map((name) => readJson(page, endpoints[name]));
  const route = targets.includes("shops") ? "/npc-shops" : "/";
  const [, ...values] = await Promise.all([
    page.goto(wiki + route, { waitUntil: "domcontentloaded", timeout: 20000 }).then(checkResponse),
    ...responses,
  ]);
  return Object.fromEntries(targets.map((target, i) => [target, values[i]]));
}

async function fetchIcon(page, name) {
  // Keep the icon requests in the same browser session as the JSON requests.
  const url = wiki + "/assets/icons/" + name;
  const [response] = await Promise.all([
    page.waitForResponse(url),
    page.evaluate(async (url) => {
      const result = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20000) });
      await result.arrayBuffer();
    }, url),
  ]);
  return checkResponse(response).body();
}

export async function withWiki(targets, generate) {
  const { chromium } = await import("playwright-core");
  const server = process.env.VENOR_WIKI_PROXY;
  const browser = await chromium.launch({
    channel: "chrome",
    proxy: server ? { server } : undefined,
  });
  try {
    const page = await browser.newPage({ locale: "hu-HU" });
    // Avoid loading the shop's entire gallery before we check the local icons.
    await page.route("**/assets/icons/**", (route) =>
      route.request().resourceType() === "image" ? route.abort() : route.fallback(),
    );
    const data = await collectWikiData(page, targets);
    await generate(data, (name) => fetchIcon(page, name));
  } finally {
    await browser.close();
  }
}
