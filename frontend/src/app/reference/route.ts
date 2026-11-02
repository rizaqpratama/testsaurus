import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ApiReference } from '@scalar/nextjs-api-reference';

async function loadOpenApiSpec(): Promise<string> {
  // Keep each read statically scoped so Turbopack traces only the spec file.
  try {
    return await readFile(path.join(process.cwd(), '../backend/openapi.yaml'), 'utf8');
  } catch {
    // Support starting from the monorepo root as well as the frontend workspace.
  }

  try {
    return await readFile(path.join(process.cwd(), 'backend/openapi.yaml'), 'utf8');
  } catch {
    // Neither supported working directory contained the spec.
  }

  throw new Error('Unable to read backend/openapi.yaml from known paths.');
}

export async function GET() {
  const content = await loadOpenApiSpec();
  return ApiReference({
    spec: {
      content,
    },
  })();
}
