import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ApiReference } from '@scalar/nextjs-api-reference';

async function loadOpenApiSpec(): Promise<string> {
  const candidatePaths = [
    path.resolve(process.cwd(), '../backend/openapi.yaml'),
    path.resolve(process.cwd(), 'backend/openapi.yaml'),
  ];

  for (const candidatePath of candidatePaths) {
    try {
      return await readFile(candidatePath, 'utf8');
    } catch {
      // Try next path candidate.
    }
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
