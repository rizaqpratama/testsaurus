#!/usr/bin/env node
import { readFileSync } from "node:fs";

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
      continue;
    }
    args[key] = next;
    i += 1;
  }
  return args;
}

function cleanupHeaders(headers) {
  return headers.filter((h) => {
    const key = h.key.toLowerCase();
    if (key.startsWith("sec-")) return false;
    return true;
  });
}

const args = parseArgs(process.argv);
if (!args.input || !args.name) {
  console.error("Usage: node scripts/convert.mjs --input <curl.txt> --name <request-name> [--collection <name>] [--workspace <name>] [--parametrize-path]");
  process.exit(1);
}

const curl = readFileSync(args.input, "utf8").trim();
console.error("[curl-to-postman] Building Postman request payload...");

const methodMatch = curl.match(/-X\s+(\w+)/i);
const urlMatch = curl.match(/(https?:\/\/[^\s'"\\]+)/i);
const headerMatches = [...curl.matchAll(/-H\s+['"]([^:'"]+):\s*([^'"]*)['"]/gi)];

const method = methodMatch ? methodMatch[1].toUpperCase() : "GET";
let url = urlMatch ? urlMatch[1] : "";
if (args["parametrize-path"]) {
  url = url.replace(/\/(\d+)(\?.*)?$/, "/{{id}}$2");
}

let headers = headerMatches.map((m) => ({ key: m[1], value: m[2] }));
headers = cleanupHeaders(headers);

const hasBody = /--data|-d\s+/i.test(curl);
if (!hasBody) {
  headers = headers.filter((h) => h.key.toLowerCase() !== "content-type");
}

const result = {
  skill: "curl-to-postman",
  name: String(args.name),
  collection: args.collection ?? null,
  workspace: args.workspace ?? null,
  request: {
    method,
    url,
    header: headers,
  },
  notes: [
    "Removed sec-* headers.",
    hasBody ? "Retained Content-Type because request body exists." : "Removed Content-Type because request body is empty.",
  ],
};

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
