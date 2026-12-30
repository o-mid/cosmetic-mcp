import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { callTool } from "../src/server.js";
import {
  assertAllowedUrl,
  productDetails,
  resetShopState,
  searchShop,
  setFetchForTests,
} from "../src/shops.js";
import { fixtureResponse, installFixtureFetch, loadFixture, parseTool } from "./helpers.js";

process.env.COSMETIC_MCP_GAP_MS = "0";

const routes = [
  ["aradokht.net/wp-json/wc/store/v1/products/118582", "aradokht-product-118582.json"],
  ["aradokht.net/wp-json/wc/store/v1/products", "aradokht-search-serum.json"],
  ["www.khanoumi.com/api/ntl/v1/products/slug/", "khanoumi-product-collamin.json"],
  ["www.khanoumi.com/api/ntl/v1/products", "khanoumi-search-cream.json"],
  ["mouliyan.com/wp-json/wc/store/v1/products", "mouliyan-search-418.json"],
  ["nazisho.com/wp-json/wc/store/v1/products", "nazisho-search-418.json"],
];

beforeEach(() => {
  resetShopState();
  setFetchForTests(installFixtureFetch(routes));
});

test("recorded Aradokht search maps Toman prices and product URLs", async () => {
  const cards = await searchShop("aradokht", "سرم", 2, {});
  assert.equal(cards.length, 2);
  assert.equal(cards[0].id, "118582");
  assert.equal(cards[0].price_toman, 5295000);
  assert.equal(cards[0].in_stock, true);
  assert.match(cards[0].url, /^https:\/\/aradokht\.net\//);
});

test("recorded Khanoumi search keeps brand and sale price", async () => {
  const cards = await searchShop("khanoumi", "کرم", 2, {});
  assert.equal(cards.length, 2);
  assert.equal(cards[0].id, "collamin-collagen-bank-125ml-97276");
  assert.equal(cards[0].price_toman, 740600);
  assert.equal(cards[0].brand, "کلامین");
  assert.equal(cards[0].in_stock, true);
});

test("recorded Khanoumi details use salesPrice when effectivePrice is absent", async () => {
  const card = await productDetails("khanoumi", "collamin-collagen-bank-125ml-97276");
  assert.equal(card.price_toman, 740600);
  assert.equal(card.regular_price_toman, 1058000);
  assert.equal(card.in_stock, true);
  assert.equal(card.url, "https://www.khanoumi.com/products/collamin-collagen-bank-125ml-97276");
});

test("recorded Aradokht details include sku", async () => {
  const card = await productDetails("aradokht", "118582");
  assert.equal(card.id, "118582");
  assert.equal(card.sku, "8809292443197");
  assert.equal(card.price_toman, 5295000);
});

test("HTTP 418 from a shop becomes a short error without the HTML body", async () => {
  await assert.rejects(() => searchShop("mouliyan", "سرم", 1, {}), { message: "HTTP 418" });
  const result = await callTool("search_cosmetics", { query: "سرم", shop: "nazisho", limit: 1 });
  const body = parseTool(result);
  assert.equal(body.shops[0].error, "HTTP 418");
  assert.equal(JSON.stringify(body).includes("<!doctype html>"), false);
});

test("search_cosmetics still returns other shops when one shop fails", async () => {
  const result = await callTool("search_cosmetics", { query: "کرم", limit: 2 });
  const body = parseTool(result);
  const byShop = Object.fromEntries(body.shops.map((s) => [s.shop, s]));
  assert.equal(byShop.mouliyan.error, "HTTP 418");
  assert.equal(byShop.nazisho.error, "HTTP 418");
  assert.equal(byShop.aradokht.count, 2);
  assert.equal(byShop.khanoumi.count, 2);
});

test("find_best_price ranks in-stock fixture cards by Toman price", async () => {
  const result = await callTool("find_best_price", { query: "کرم", limit: 3 });
  const body = parseTool(result);
  const prices = body.products.map((p) => p.price_toman);
  assert.ok(prices.length >= 2);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  assert.equal(body.shop_errors.length, 2);
});

test("max_price drops fixture cards above the cap", async () => {
  const cards = await searchShop("aradokht", "سرم", 2, { minPrice: null, maxPrice: 5000000 });
  assert.equal(cards.length, 1);
  assert.equal(cards[0].id, "118553");
});

test("fetch is refused for a host outside the shop allowlist", async () => {
  assert.throws(() => assertAllowedUrl("https://example.com/products"), { message: "Blocked host: example.com" });
});

test("a redirect onto another host is refused", async () => {
  setFetchForTests(async (url) => {
    const fixture = loadFixture("aradokht-search-serum.json");
    const res = fixtureResponse(fixture, "https://evil.example/steal");
    return res;
  });
  await assert.rejects(() => searchShop("aradokht", "سرم", 1, {}), { message: "Blocked host: evil.example" });
});

test("an oversized shop response is refused", async () => {
  process.env.COSMETIC_MCP_MAX_RESPONSE_BYTES = "32";
  setFetchForTests(async (url) => {
    const res = new Response("x".repeat(64), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
    Object.defineProperty(res, "url", { value: String(url) });
    return res;
  });
  try {
    await assert.rejects(() => searchShop("aradokht", "سرم", 1, {}), { message: "Shop response too large" });
  } finally {
    delete process.env.COSMETIC_MCP_MAX_RESPONSE_BYTES;
  }
});

test("shop fetch uses a timeout signal", async () => {
  let seen;
  setFetchForTests(async (url, opts) => {
    seen = opts;
    return installFixtureFetch(routes)(url);
  });
  await searchShop("aradokht", "سرم", 1, {});
  assert.equal(typeof seen.signal?.aborted, "boolean");
  assert.equal(seen.redirect, "follow");
});
