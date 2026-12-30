import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createHttpServer, handle } from "../src/index.js";
import { resetShopState, setFetchForTests } from "../src/shops.js";
import { installFixtureFetch } from "./helpers.js";

process.env.COSMETIC_MCP_GAP_MS = "0";

const routes = [
  ["aradokht.net/wp-json/wc/store/v1/products/118582", "aradokht-product-118582.json"],
  ["aradokht.net/wp-json/wc/store/v1/products", "aradokht-search-serum.json"],
  ["www.khanoumi.com/api/ntl/v1/products/slug/", "khanoumi-product-collamin.json"],
  ["www.khanoumi.com/api/ntl/v1/products", "khanoumi-search-cream.json"],
  ["mouliyan.com/wp-json/wc/store/v1/products", "mouliyan-search-418.json"],
  ["nazisho.com/wp-json/wc/store/v1/products", "nazisho-search-418.json"],
];

let server;
let base;

before(async () => {
  resetShopState();
  setFetchForTests(installFixtureFetch(routes));
  server = createHttpServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  base = `http://127.0.0.1:${port}`;
});

after(async () => {
  setFetchForTests(null);
  await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});

async function rpc(payload) {
  const res = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  return { res, text };
}

function dataLine(text) {
  const line = text.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(line.slice(5));
}

test("GET /health returns the server version", async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, name: "cosmetic-mcp", version: "0.2.0" });
});

test("initialize returns the cosmetic-mcp server info", async () => {
  const { res, text } = await rpc({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "0" } },
  });
  assert.equal(res.status, 200);
  const msg = dataLine(text);
  assert.equal(msg.result.serverInfo.name, "cosmetic-mcp");
});

test("a JSON-RPC notification gets HTTP 202 and no body", async () => {
  const { res, text } = await rpc({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(res.status, 202);
  assert.equal(text, "");
});

test("tools/list returns the four tools", async () => {
  const { text } = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  const names = dataLine(text).result.tools.map((t) => t.name);
  assert.deepEqual(names, ["list_shops", "search_cosmetics", "find_best_price", "product_details"]);
});

test("tools/call search_cosmetics reads recorded fixtures", async () => {
  const { text } = await rpc({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "search_cosmetics", arguments: { query: "سرم", shop: "aradokht", limit: 2 } },
  });
  const body = JSON.parse(dataLine(text).result.content[0].text);
  assert.equal(body.shops[0].count, 2);
  assert.equal(body.shops[0].products[0].price_toman, 5295000);
});

test("invalid JSON returns HTTP 400", async () => {
  const res = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "not-json",
  });
  assert.equal(res.status, 400);
});

async function postOversized(bytes) {
  const res = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: Buffer.alloc(bytes, 0x61),
  });
  const text = await res.text();
  return { status: res.status, text, json: JSON.parse(text) };
}

test("POST /mcp with a 1.1 MB body returns HTTP 413 JSON", async () => {
  const result = await postOversized(1_100_000);
  assert.equal(result.status, 413);
  assert.deepEqual(result.json, { error: "body too large" });
});

test("POST /mcp with a 2 MB body returns HTTP 413 JSON", async () => {
  const result = await postOversized(2_000_000);
  assert.equal(result.status, 413);
  assert.deepEqual(result.json, { error: "body too large" });
});

test("tools/call without a name is an invalid params error", async () => {
  const msg = await handle({ jsonrpc: "2.0", id: 9, method: "tools/call", params: {} });
  assert.equal(msg.error.code, -32602);
});
