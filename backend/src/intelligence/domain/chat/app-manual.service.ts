import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { promises as fs } from 'node:fs';
import { join, relative } from 'node:path';

interface ManualSection {
  title: string;
  source: string;
  content: string;
  searchText: string;
}

@Injectable()
export class AppManualService implements OnModuleInit {
  private readonly logger = new Logger(AppManualService.name);
  private sections: ManualSection[] = [];
  private lastDocsDir: string | null = null;
  private lastLoadError: string | null = null;

  async onModuleInit(): Promise<void> {
    await this.loadDocs();
  }

  getContextForPrompt(query: string, pathname?: string): string | null {
    if (this.sections.length === 0) return null;

    const tokens = this.collectTokens(query, pathname);
    if (tokens.length === 0) return null;

    const ranked = this.sections
      .map((section) => ({
        section,
        score: this.scoreSection(section, tokens, pathname),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);

    if (ranked.length === 0) return null;

    const formatted = ranked.map(({ section }) => {
      const snippet = section.content.length > 1200
        ? `${section.content.slice(0, 1200)}...`
        : section.content;
      return `Source: ${section.source}\nSection: ${section.title}\n${snippet}`;
    }).join('\n\n---\n\n');

    return `[App manual excerpts from docs/]\n${formatted}\n\n`;
  }

  getDebugStats(): { sectionCount: number; lastDocsDir: string | null; lastLoadError: string | null } {
    return {
      sectionCount: this.sections.length,
      lastDocsDir: this.lastDocsDir,
      lastLoadError: this.lastLoadError,
    };
  }

  private async loadDocs(): Promise<void> {
    try {
      const docsDir = await this.resolveDocsDir();
      const monorepoRoot = join(docsDir, '..');
      const files = await this.listMarkdownFiles(docsDir);
      const sections: ManualSection[] = [];

      for (const file of files) {
        const raw = await fs.readFile(file, 'utf8');
        sections.push(...this.extractSections(raw, relative(monorepoRoot, file)));
      }

      this.sections = sections;
      this.lastDocsDir = docsDir;
      this.lastLoadError = null;
      this.logger.log(`Loaded ${sections.length} app manual section(s) from ${docsDir}`);
    } catch (err: any) {
      this.sections = [];
      this.lastLoadError = err.message;
      this.logger.warn(`Failed to load docs manual content: ${err.message}`);
    }
  }

  private async resolveDocsDir(): Promise<string> {
    const candidates = Array.from(new Set([
      join(process.cwd(), 'docs'),
      join(process.cwd(), '..', 'docs'),
      join(process.cwd(), '..', '..', 'docs'),
      join(__dirname, '..', '..', '..', '..', 'docs'),
      join(__dirname, '..', '..', '..', '..', '..', 'docs'),
      join(__dirname, '..', '..', '..', 'docs'),
    ]));

    for (const dir of candidates) {
      if (await this.isDirectory(dir)) return dir;
    }

    throw new Error(`docs directory not found in candidates: ${candidates.join(', ')}`);
  }

  private async isDirectory(path: string): Promise<boolean> {
    try {
      const stat = await fs.stat(path);
      return stat.isDirectory();
    } catch {
      return false;
    }
  }

  private async listMarkdownFiles(dir: string): Promise<string[]> {
    const out: string[] = [];
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        out.push(...await this.listMarkdownFiles(full));
        continue;
      }
      if (entry.isFile() && full.toLowerCase().endsWith('.md')) out.push(full);
    }
    return out;
  }

  private extractSections(raw: string, source: string): ManualSection[] {
    const cleaned = raw
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
      .replace(/\[[^\]]+\]\([^)]+\)/g, ' ')
      .replace(/\r/g, '');

    const lines = cleaned.split('\n');
    const sections: ManualSection[] = [];
    let currentTitle = source;
    let current: string[] = [];

    const flush = () => {
      const content = current.join('\n').trim();
      if (!content) return;
      const normalized = content.replace(/\s+/g, ' ').trim();
      sections.push({
        title: currentTitle,
        source,
        content: normalized,
        searchText: `${source} ${currentTitle} ${normalized}`.toLowerCase(),
      });
    };

    for (const line of lines) {
      const heading = line.match(/^##\s+(.+)/);
      if (heading) {
        flush();
        currentTitle = heading[1].trim();
        current = [];
      } else {
        current.push(line);
      }
    }
    flush();

    if (sections.length === 0) {
      const fallback = cleaned.replace(/\s+/g, ' ').trim();
      if (fallback) {
        sections.push({
          title: source,
          source,
          content: fallback,
          searchText: `${source} ${fallback}`.toLowerCase(),
        });
      }
    }

    return sections;
  }

  private collectTokens(query: string, pathname?: string): string[] {
    const stop = new Set([
      'the', 'and', 'for', 'how', 'use', 'this', 'that', 'with', 'from',
      'page', 'help', 'guide', 'what', 'where', 'when', 'why', 'can',
    ]);
    const qTokens = query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 2 && !stop.has(t));

    const pTokens = (pathname ?? '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 2 && !/^\d+$/.test(t));

    return [...new Set([...qTokens, ...pTokens])];
  }

  private scoreSection(section: ManualSection, tokens: string[], pathname?: string): number {
    let score = 0;
    for (const token of tokens) {
      if (section.searchText.includes(token)) score += 2;
      if (section.source.toLowerCase().includes(token)) score += 2;
      if (section.title.toLowerCase().includes(token)) score += 3;
    }

    if (pathname) {
      if (pathname.includes('/test-runs') && section.searchText.includes('test run')) score += 4;
      if (pathname.includes('/test-cases') && section.searchText.includes('test case')) score += 4;
      if (pathname.includes('/knowledge') && section.searchText.includes('knowledge')) score += 4;
      if (pathname.includes('/generation-profiles') && section.searchText.includes('generation profile')) score += 4;
      if (pathname.includes('/members') && section.searchText.includes('member')) score += 4;
    }

    return score;
  }
}

