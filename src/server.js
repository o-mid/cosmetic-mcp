import { SHOPS, productDetails, searchShop } from "./shops.js";

const shopsEnum = SHOPS.map((s) => s.id);
const QUERY_MAX = 200;
const BRAND_MAX = 80;
const ID_MAX = 200;
const PRICE_MAX = 1_000_000_000;

export const tools = [
  {
    name: "list_shops",
    description: "The four shops this server can read. Khanoumi is the whole catalog.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "search_cosmetics",
    description:
      "Search product cards across Aradokht, Mouliyan, Nazisho, and Khanoumi. Prices are in Toman. Pass shop to search one store, or brand to narrow Khanoumi.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 1, maxLength: QUERY_MAX, description: "Product words, in Persian or English." },
        shop: { type: "string", enum: shopsEnum, description: "Limit the search to one shop." },
        brand: { type: "string", maxLength: BRAND_MAX, description: "Khanoumi brand slug, such as sheglam. Ignored by the other shops." },
        min_price: { type: "integer", minimum: 1, maximum: PRICE_MAX, description: "Minimum price in Toman." },
        max_price: { type: "integer", minimum: 1, maximum: PRICE_MAX, description: "Maximum price in Toman." },
        in_stock: { type: "boolean", description: "Only products the shop marks as in stock." },
        limit: { type: "integer", minimum: 1, maximum: 10, description: "Cards per shop. Default 5." },
      },
      required: ["query"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "find_best_price",
    description:
      "Same search as search_cosmetics, then one list sorted by the cheapest in-stock Toman price.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 1, maxLength: QUERY_MAX },
        brand: { type: "string", maxLength: BRAND_MAX, description: "Khanoumi brand slug. Ignored by the other shops." },
        min_price: { type: "integer", minimum: 1, maximum: PRICE_MAX },
        max_price: { type: "integer", minimum: 1, maximum: PRICE_MAX },
        limit: { type: "integer", minimum: 1, maximum: 10, description: "How many cheapest cards to return. Default 5." },
      },
      required: ["query"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "product_details",
    description: "One product from one shop. Use the id returned by search.",
    inputSchema: {
      type: "object",
      properties: {
        shop: { type: "string", enum: shopsEnum },
        id: { type: "string", minLength: 1, maxLength: ID_MAX, description: "WooCommerce product id, or the Khanoumi product slug." },
      },
      required: ["shop", "id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
];

function textResult(data, isError = false) {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    isError,
  };
}

function fail(message) {
  return textResult({ error: message }, true);
}

function asArgs(args) {
  if (args == null) return {};
  if (typeof args !== "object" || Array.isArray(args)) {
    throw new Error("arguments must be an object");
  }
  return args;
}

function rejectUnknown(args, allowed) {
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) throw new Error(`Unknown argument: ${key}`);
  }
}

function readQuery(args) {
  if (typeof args.query !== "string") throw new Error("query must be a string");
  const query = args.query.trim();
  if (!query) throw new Error("query is required");
  if (query.length > QUERY_MAX) throw new Error(`query must be at most ${QUERY_MAX} characters`);
  return query;
}

function readLimit(args) {
  if (args.limit == null) return 5;
  if (typeof args.limit !== "number" || !Number.isInteger(args.limit)) {
    throw new Error("limit must be an integer");
  }
  if (args.limit < 1 || args.limit > 10) throw new Error("limit must be between 1 and 10");
  return args.limit;
}

function readPrice(args, key) {
  if (args[key] == null) return null;
  if (typeof args[key] !== "number" || !Number.isInteger(args[key])) {
    throw new Error(`${key} must be an integer`);
  }
  if (args[key] < 1 || args[key] > PRICE_MAX) {
    throw new Error(`${key} must be between 1 and ${PRICE_MAX}`);
  }
  return args[key];
}

function readBrand(args) {
  if (args.brand == null) return "";
  if (typeof args.brand !== "string") throw new Error("brand must be a string");
  const brand = args.brand.trim();
  if (brand.length > BRAND_MAX) throw new Error(`brand must be at most ${BRAND_MAX} characters`);
  return brand;
}

function readShop(args, required) {
  if (args.shop == null) {
    if (required) throw new Error("shop is required");
    return null;
  }
  if (typeof args.shop !== "string") throw new Error("shop must be a string");
  if (!SHOPS.some((s) => s.id === args.shop)) throw new Error(`Unknown shop: ${args.shop}`);
  return args.shop;
}

function readInStock(args) {
  if (args.in_stock == null) return false;
  if (typeof args.in_stock !== "boolean") throw new Error("in_stock must be a boolean");
  return args.in_stock;
}

function searchOpts(args, withStock) {
  const minPrice = readPrice(args, "min_price");
  const maxPrice = readPrice(args, "max_price");
  if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
    throw new Error("min_price must be less than or equal to max_price");
  }
  return {
    brand: readBrand(args),
    inStock: withStock ? readInStock(args) : true,
    minPrice,
    maxPrice,
  };
}

export async function callTool(name, args) {
  try {
    const input = asArgs(args);
    if (name === "list_shops") {
      rejectUnknown(input, []);
      return textResult({
        shops: SHOPS.map((s) => ({
          id: s.id,
          name: s.name,
          site: s.site,
          note: s.note,
        })),
      });
    }
    if (name === "search_cosmetics" || name === "find_best_price") {
      const allowed = name === "search_cosmetics"
        ? ["query", "shop", "brand", "min_price", "max_price", "in_stock", "limit"]
        : ["query", "brand", "min_price", "max_price", "limit"];
      rejectUnknown(input, allowed);
      const query = readQuery(input);
      const limit = readLimit(input);
      const perShop = name === "find_best_price" ? Math.min(10, Math.max(limit, 8)) : limit;
      const opts = searchOpts(input, name === "search_cosmetics");
      const shop = name === "search_cosmetics" ? readShop(input, false) : null;
      const ids = shop ? [shop] : SHOPS.map((s) => s.id);
      const shops = [];
      for (const id of ids) {
        try {
          const products = await searchShop(id, query, perShop, opts);
          shops.push({ shop: id, count: products.length, products });
        } catch (err) {
          shops.push({ shop: id, count: 0, products: [], error: err.message });
        }
      }
      if (name === "search_cosmetics") return textResult({ query, shops });
      const ranked = shops
        .flatMap((s) => s.products)
        .filter((p) => p.in_stock && p.price_toman != null)
        .sort((a, b) => a.price_toman - b.price_toman)
        .slice(0, limit);
      return textResult({
        query,
        products: ranked,
        shop_errors: shops.filter((s) => s.error).map((s) => ({ shop: s.shop, error: s.error })),
      });
    }
    if (name === "product_details") {
      rejectUnknown(input, ["shop", "id"]);
      const shop = readShop(input, true);
      if (typeof input.id !== "string") throw new Error("id must be a string");
      const id = input.id.trim();
      if (!id) throw new Error("shop and id are required");
      if (id.length > ID_MAX) throw new Error(`id must be at most ${ID_MAX} characters`);
      return textResult(await productDetails(shop, id));
    }
    return fail(`Unknown tool: ${name}`);
  } catch (err) {
    return fail(err.message);
  }
}
