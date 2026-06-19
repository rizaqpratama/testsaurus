import { defineDocs, defineConfig } from 'fumadocs-mdx/config';
import { z } from 'zod';

export const docs = defineDocs({
  dir: '../docs',
  docs: {
    files: [
      'index.md',
      'intro.md',
      'infrastructure.md',
      'user-guide.md',
      'backend/**/*.md',
      'frontend/**/*.md',
      'api/**/*.md',
    ],
    schema: z
      .object({
        title: z.string().optional(),
        description: z.string().optional(),
      })
      .passthrough(),
  },
});

export default defineConfig();
