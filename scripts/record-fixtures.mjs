import { writeFileSync } from "node:fs";

const UA = "cosmetic-mcp/0.2.0 (+read-only product search)";

async function save(path, url) {
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": UA },
    signal: AbortSignal.timeout(20000),
  });
  const buf = Buffer.from(await res.arrayBuffer());
  const meta = {
    recorded_at: new Date().toISOString(),
    request_url: url,
    status: res.status,
    content_type: res.headers.get("content-type"),
    final_url: res.url,
    bytes: buf.length,
  };
  const contentType = res.headers.get("content-type") || "";
  const payload = contentType.includes("json")
    ? { meta, body: JSON.parse(buf.toString("utf8")) }
    : { meta, body_text: buf.toString("utf8") };
  writeFileSync(path, JSON.stringify(payload) + "\n");
  console.log(`${path} status=${meta.status} bytes=${meta.bytes}`);
}

await save("fixtures/aradokht-search-serum.json", "https://aradokht.net/wp-json/wc/store/v1/products?search=%D8%B3%D8%B1%D9%85&per_page=2");
await save("fixtures/aradokht-product-118582.json", "https://aradokht.net/wp-json/wc/store/v1/products/118582");
await save("fixtures/khanoumi-search-cream.json", "https://www.khanoumi.com/api/ntl/v1/products?page_number=1&page_size=2&query=%DA%A9%D8%B1%D9%85");
await save("fixtures/khanoumi-product-collamin.json", "https://www.khanoumi.com/api/ntl/v1/products/slug/collamin-collagen-bank-125ml-97276");
await save("fixtures/mouliyan-search-418.json", "https://mouliyan.com/wp-json/wc/store/v1/products?search=%D8%B3%D8%B1%D9%85&per_page=1");
await save("fixtures/nazisho-search-418.json", "https://nazisho.com/wp-json/wc/store/v1/products?search=%D8%B3%D8%B1%D9%85&per_page=1");
