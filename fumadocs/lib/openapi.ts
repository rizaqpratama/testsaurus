import { existsSync } from 'node:fs';
import path from 'node:path';
import { createOpenAPI } from 'fumadocs-openapi/server';

const candidatePaths = [
  path.resolve(process.cwd(), 'backend/openapi.yaml'),
  path.resolve(process.cwd(), '../backend/openapi.yaml'),
];

const inputPath = candidatePaths.find((candidatePath) => existsSync(candidatePath));

if (!inputPath) {
  throw new Error('Unable to locate backend/openapi.yaml from known paths.');
}

export const openapi = createOpenAPI({
  input: [inputPath],
});
