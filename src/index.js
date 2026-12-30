#!/usr/bin/env node
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { callTool, tools } from "./server.js";

const SERVER = { name: "cosmetic-mcp", version: "0.2.0" };
const MAX_BODY_BYTES = 1_000_000;
const REQUEST_TIMEOUT_MS = 30_000;

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

export async function handle(msg) {
  if (msg == null || typeof msg !== "object" || Array.isArray(msg)) {
    return rpcError(null, -32600, "Invalid Request");
  }
  const { id, method, params } = msg;
  if (typeof method !== "string") {
    return id == null ? null : rpcError(id, -32600, "Invalid Request");
  }
  if (method === "initialize") {
    return rpcResult(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: SERVER,
    });
  }
  if (method === "notifications/initialized" || method === "ping") {
    return id == null ? null : rpcResult(id, {});
  }
  if (method === "tools/list") {
    return rpcResult(id, { tools });
  }
  if (method === "tools/call") {
    if (params == null || typeof params !== "object" || Array.isArray(params)) {
      return rpcError(id, -32602, "Invalid params");
    }
    if (typeof params.name !== "string" || !params.name) {
      return rpcError(id, -32602, "Invalid params");
    }
    const result = await callTool(params.name, params.arguments ?? {});
    return rpcResult(id, result);
  }
  if (id == null) return null;
  return rpcError(id, -32601, `Method not found: ${method}`);
}

function startStdio() {
  let buf = Buffer.alloc(0);
  process.stdin.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      const headerEnd = buf.indexOf("\r\n\r\n");
      if (headerEnd === -1) {
        const lineEnd = buf.indexOf("\n");
        if (lineEnd === -1) return;
        const line = buf.slice(0, lineEnd).toString("utf8").trim();
        buf = buf.slice(lineEnd + 1);
        if (!line.startsWith("{")) continue;
        void dispatch(line);
        continue;
      }
      const header = buf.slice(0, headerEnd).toString("utf8");
      const match = /content-length:\s*(\d+)/i.exec(header);
      if (!match) {
        buf = buf.slice(headerEnd + 4);
        continue;
      }
      const len = Number(match[1]);
      if (!Number.isFinite(len) || len < 0 || len > MAX_BODY_BYTES) {
        buf = Buffer.alloc(0);
        return;
      }
      const start = headerEnd + 4;
      if (buf.length < start + len) return;
      const body = buf.slice(start, start + len).toString("utf8");
      buf = buf.slice(start + len);
      void dispatch(body);
    }
  });
}

async function dispatch(body) {
  let msg;
  try {
    msg = JSON.parse(body);
  } catch {
    return;
  }
  const response = await handle(msg);
  if (!response) return;
  const json = JSON.stringify(response);
  const payload = Buffer.from(json, "utf8");
  process.stdout.write(`Content-Length: ${payload.length}\r\n\r\n`);
  process.stdout.write(payload);
}

function bodyTooLargeError() {
  const err = new Error("body too large");
  err.statusCode = 413;
  return err;
}

function drainRequest(req) {
  if (!req.readableEnded && !req.destroyed) req.resume();
}

async function readBody(req, maxBytes) {
  const declared = Number(req.headers["content-length"]);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw bodyTooLargeError();
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      req.pause();
      throw bodyTooLargeError();
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function sendBodyTooLarge(req, res) {
  drainRequest(req);
  if (res.headersSent) return;
  res.writeHead(413, {
    "content-type": "application/json",
    connection: "close",
  });
  res.end(JSON.stringify({ error: "body too large" }));
}

export function createHttpServer() {
  const server = createServer(async (req, res) => {
    try {
      if (req.method === "GET" && req.url === "/health") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true, ...SERVER }));
        return;
      }
      if (req.method === "OPTIONS" && req.url?.startsWith("/mcp")) {
        res.writeHead(204, {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type, accept",
        });
        res.end();
        return;
      }
      if (req.method !== "POST" || !req.url?.startsWith("/mcp")) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "not found" }));
        return;
      }
      let raw;
      try {
        raw = await readBody(req, MAX_BODY_BYTES);
      } catch (err) {
        if (err.statusCode === 413) {
          sendBodyTooLarge(req, res);
          return;
        }
        throw err;
      }
      let msg;
      try {
        msg = JSON.parse(raw.toString("utf8"));
      } catch {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "invalid json" }));
        return;
      }
      const response = await handle(msg);
      if (!response) {
        res.writeHead(202, {
          "access-control-allow-origin": "*",
          "cache-control": "no-cache",
        });
        res.end();
        return;
      }
      const body = JSON.stringify(response);
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "access-control-allow-origin": "*",
        "cache-control": "no-cache",
      });
      res.end(`data: ${body}\n\n`);
    } catch {
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "internal error" }));
      } else {
        res.end();
      }
    }
  });
  server.requestTimeout = REQUEST_TIMEOUT_MS;
  server.headersTimeout = REQUEST_TIMEOUT_MS;
  server.timeout = REQUEST_TIMEOUT_MS;
  return server;
}

function startHttp(port) {
  const server = createHttpServer();
  server.listen(port, "0.0.0.0", () => {
    process.stderr.write(`cosmetic-mcp listening on http://0.0.0.0:${port}/mcp\n`);
  });
}

function isMain() {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(entry).href;
}

if (isMain()) {
  const httpFlag = process.argv.indexOf("--http");
  if (httpFlag !== -1) {
    const port = Number(process.argv[httpFlag + 1] || process.env.PORT) || 8787;
    startHttp(port);
  } else {
    startStdio();
  }
}
