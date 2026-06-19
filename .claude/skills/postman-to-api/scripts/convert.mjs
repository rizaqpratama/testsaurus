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

const args = parseArgs(process.argv);
if (!args.input || !args.domain || !args.feature) {
  console.error("Usage: node scripts/convert.mjs --input <json> --domain <name> --feature <name> [--with-fixture] [--with-steps]");
  process.exit(1);
}

const raw = readFileSync(args.input, "utf8");
const request = JSON.parse(raw);

console.error("[postman-to-api] Converting request to Python artifact plan...");

const featureSnake = String(args.feature).replace(/-/g, "_");
const domain = String(args.domain);

const generated = [
  `src/clients/${domain}/${domain}_client.py`,
  `src/domains/${domain}/requests/${featureSnake}_request.py`,
  `src/domains/${domain}/responses/${featureSnake}_response.py`,
];

if (args["with-fixture"]) generated.push(`src/clients/${domain}/fixture.py`);
if (args["with-steps"]) generated.push(`src/steps/${featureSnake}_steps.py`);

const result = {
  skill: "postman-to-api",
  request_name: request?.name ?? null,
  domain,
  feature: String(args.feature),
  generated,
  notes: [
    "Use references/api-client-rules.md to finalize models, validators, and fixtures.",
  ],
};

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
