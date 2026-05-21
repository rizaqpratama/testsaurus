/**
 * Generates openapi.yaml by fetching the spec from a running backend.
 * Usage: BACKEND_URL=http://localhost:3001 node scripts/fetch-spec.mjs
 */
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';

const backendUrl = process.env.BACKEND_URL || 'http://localhost:3001';

async function fetchSpec() {
  const res = await fetch(`${backendUrl}/api/yaml`);
  if (!res.ok) {
    throw new Error(`Failed to fetch spec: ${res.status} ${res.statusText}`);
  }

  const text = await res.text();
  const outputPath = path.resolve('openapi.yaml');
  fs.writeFileSync(outputPath, text, 'utf8');
  console.log(`OpenAPI spec written to ${outputPath}`);
}

fetchSpec().catch((err) => {
  console.error('Failed to generate spec:', err.message);
  console.error('Make sure the backend is running: npm run dev:backend');
  process.exit(1);
});
