# Cosmetic MCP

Read-only MCP server for four cosmetics shops. One search asks each shop and returns product cards with the price in Toman and a link to the product page. No API key. Nothing is written back to any shop.

This project is not affiliated with آرا دخت, مولیان, نازی شو, or خانومی.

The framework version of this idea lives in [mcp-connector-kit](https://github.com/o-mid/mcp-connector-kit).

## Shops

| Id | Shop | What is searched |
|---|---|---|
| `aradokht` | [آرا دخت](https://aradokht.net/) | The shop catalog |
| `mouliyan` | [مولیان](https://mouliyan.com/) | The shop catalog |
| `nazisho` | [نازی شو](https://nazisho.com/) | The shop catalog |
| `khanoumi` | [خانومی](https://www.khanoumi.com/) | The whole catalog. `brand` narrows it, for example `sheglam` |

آرا دخت, مولیان, and نازی شو are WooCommerce stores. Their public Store API is what this server reads. خانومی is a different site. A search there covers the whole catalog. Pass `brand: "sheglam"` when you only want that brand.

Outbound requests go only to `aradokht.net`, `mouliyan.com`, `nazisho.com`, `khanoumi.com`, and the `www` host of each. A redirect onto any other host is refused.

## Quickstart

Node.js 18 or newer. There are no npm dependencies.

```bash
npm test
node src/index.js --http 8787
```

`npm start` is the same HTTP server. It listens on `PORT` (default 8787). MCP clients post JSON-RPC to `/mcp`. `GET /health` returns the name and version.

These commands were run from this repo. The HTTP server was started with `node src/index.js --http 18787`. `GET http://127.0.0.1:18787/health` returned `{"ok":true,"name":"cosmetic-mcp","version":"0.2.0"}`. A stdio `initialize` call returned the same server name and version. Offline tests do not call the shops.

For a desktop client that starts a process, set the working directory to this repo:

```json
{
  "mcpServers": {
    "cosmetics": {
      "command": "node",
      "args": ["src/index.js"]
    }
  }
}
```

HTTP transport:

```json
{
  "mcpServers": {
    "cosmetics": {
      "url": "http://127.0.0.1:8787/mcp"
    }
  }
}
```

## Tools

| Tool | What it answers |
|---|---|
| `list_shops` | The four shops and what each one covers |
| `search_cosmetics` | Cards from every shop, or one shop if you pass `shop`. Optional `brand` (Khanoumi), `min_price`, `max_price`, `in_stock`. `limit` is per shop, integer 1 to 10, default 5 |
| `find_best_price` | The same search, in-stock cards only, cheapest Toman price first |
| `product_details` | One product. `id` is the WooCommerce id, or the Khanoumi slug from search |

A card has `shop`, `title`, `price_toman`, `regular_price_toman`, `on_sale`, `in_stock`, and `url`. Prices are the numbers the shop is showing, in Toman. If one shop fails, the others still come back, and that shop has an `error` field.

`query` is required and must be a string of 1 to 200 characters after trim. Price filters must be integers. Unknown arguments are rejected.

Nothing is stored as a product database. A successful shop response stays in memory for 3 minutes, up to 32 URLs. Calls to the shops are spaced 400ms apart. Each shop request times out after 15 seconds. A shop response larger than 2,000,000 bytes is refused. An incoming MCP HTTP body larger than 1,000,000 bytes is refused. This server does not walk a whole catalog on a schedule.

## Tests

```bash
npm test
```

That suite uses the JSON recorded under `fixtures/`. It does not need the shops to be up.

To record those fixtures again, with network access:

```bash
node scripts/record-fixtures.mjs
```

Live check against a running local server:

```bash
node src/index.js --http 8787
node scripts/verify.mjs
```

`verify.mjs` needs the shops. A shop that returns an error is reported; the script still needs at least one shop to return a priced card.

That live check was run against `http://127.0.0.1:18787/mcp` and printed `ok shops=aradokht,khanoumi failed=mouliyan:HTTP 418,nazisho:HTTP 418 khanoumi_brands=کلامین|سان سیف|اسکین 1004|دکتر آلتیا best=464000`.

## Known limits

- Mouliyan and Nazisho returned HTTP 418 with a browser-check HTML page when this repo was checked on 2026-12-30. The server then reports `HTTP 418` for that shop and still returns the others.
- Khanoumi product details omit `hasStock`. Stock on that path falls back to `isSalable`.
- Khanoumi search asks for `page_size`, then keeps a card only when every query token of length 2 or more appears in the title or brand.
- WooCommerce search asks for `per_page` and then applies `in_stock` locally. A page of out-of-stock hits can come back short.
- The HTTP transport answers POST `/mcp` with a single `text/event-stream` `data:` line. It does not keep an MCP session, and GET `/mcp` returns 404.
- There is no authentication and no per-client rate limit. CORS allows any origin.
- JSON-RPC batches are not supported.
- Stdio accepts `Content-Length` frames and newline-delimited JSON. A parse error on stdio is dropped.
- This repo does not ship a public hosted URL.

## Check

```bash
npm test
```
