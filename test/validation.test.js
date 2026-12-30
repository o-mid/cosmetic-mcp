import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { callTool } from "../src/server.js";
import { resetShopState, setFetchForTests } from "../src/shops.js";
import { parseTool } from "./helpers.js";

process.env.COSMETIC_MCP_GAP_MS = "0";

beforeEach(() => {
  resetShopState();
  setFetchForTests(async () => {
    throw new Error("network should not be used");
  });
});

test("search_cosmetics rejects a missing query", async () => {
  const result = await callTool("search_cosmetics", {});
  assert.equal(result.isError, true);
  assert.equal(parseTool(result).error, "query must be a string");
});

test("search_cosmetics rejects a numeric query", async () => {
  const result = await callTool("search_cosmetics", { query: 12 });
  assert.equal(result.isError, true);
  assert.equal(parseTool(result).error, "query must be a string");
});

test("search_cosmetics rejects limit 0", async () => {
  const result = await callTool("search_cosmetics", { query: "serum", limit: 0 });
  assert.equal(result.isError, true);
  assert.equal(parseTool(result).error, "limit must be between 1 and 10");
});

test("search_cosmetics rejects limit 99", async () => {
  const result = await callTool("search_cosmetics", { query: "serum", limit: 99 });
  assert.equal(result.isError, true);
  assert.equal(parseTool(result).error, "limit must be between 1 and 10");
});

test("search_cosmetics rejects a negative limit", async () => {
  const result = await callTool("search_cosmetics", { query: "serum", limit: -3 });
  assert.equal(result.isError, true);
  assert.equal(parseTool(result).error, "limit must be between 1 and 10");
});

test("search_cosmetics rejects a string min_price", async () => {
  const result = await callTool("search_cosmetics", { query: "serum", min_price: "700000" });
  assert.equal(result.isError, true);
  assert.equal(parseTool(result).error, "min_price must be an integer");
});

test("search_cosmetics rejects a string in_stock flag", async () => {
  const result = await callTool("search_cosmetics", { query: "serum", in_stock: "true" });
  assert.equal(result.isError, true);
  assert.equal(parseTool(result).error, "in_stock must be a boolean");
});

test("search_cosmetics rejects an unknown shop", async () => {
  const result = await callTool("search_cosmetics", { query: "serum", shop: "nope" });
  assert.equal(result.isError, true);
  assert.equal(parseTool(result).error, "Unknown shop: nope");
});

test("search_cosmetics rejects unknown arguments", async () => {
  const result = await callTool("search_cosmetics", { query: "serum", colour: "red" });
  assert.equal(result.isError, true);
  assert.equal(parseTool(result).error, "Unknown argument: colour");
});

test("product_details rejects a missing id", async () => {
  const result = await callTool("product_details", { shop: "khanoumi" });
  assert.equal(result.isError, true);
  assert.equal(parseTool(result).error, "id must be a string");
});

test("list_shops does not call the network", async () => {
  const result = await callTool("list_shops", {});
  assert.equal(result.isError, false);
  assert.equal(parseTool(result).shops.length, 4);
});
