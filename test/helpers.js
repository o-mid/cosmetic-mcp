import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");

export function loadFixture(name) {
  return JSON.parse(readFileSync(join(fixturesDir, name), "utf8"));
}

export function fixtureResponse(fixture, url) {
  const headers = { "content-type": fixture.meta.content_type || "application/json" };
  const body = fixture.body_text != null ? fixture.body_text : JSON.stringify(fixture.body);
  const res = new Response(body, { status: fixture.meta.status, headers });
  Object.defineProperty(res, "url", { value: url });
  return res;
}

export function parseTool(result) {
  return JSON.parse(result.content[0].text);
}

export function installFixtureFetch(routes) {
  return async (url) => {
    const href = String(url);
    for (const [match, fixtureName] of routes) {
      if (href.includes(match)) {
        return fixtureResponse(loadFixture(fixtureName), href);
      }
    }
    throw new Error(`no fixture for ${href}`);
  };
}
