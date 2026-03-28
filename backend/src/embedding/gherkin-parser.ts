import * as crypto from 'crypto';
import { Parser, AstBuilder, GherkinClassicTokenMatcher } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';

export interface ParsedGherkin {
  feature: string;
  scenario: string;
  givenSteps: string[];
  whenSteps: string[];
  thenSteps: string[];
}

export interface MetadataEntry {
  key: string;
  value: string;
}

const SIGNAL_METADATA_KEYS = new Set(['platform', 'component', 'module', 'area']);

// ── Gherkin parsing ───────────────────────────────────────────────────────────

/**
 * Parse raw Gherkin text into structured sections.
 * Falls back to regex extraction if the official parser fails (e.g. partial/invalid Gherkin).
 */
export function parseGherkin(content: string): ParsedGherkin {
  if (!content || !content.trim()) {
    return { feature: '', scenario: '', givenSteps: [], whenSteps: [], thenSteps: [] };
  }

  try {
    return parseGherkinOfficial(content);
  } catch {
    return parseGherkinRegex(content);
  }
}

function parseGherkinOfficial(content: string): ParsedGherkin {
  const parser = new Parser(new AstBuilder(IdGenerator.uuid()), new GherkinClassicTokenMatcher());
  const ast = parser.parse(content) as any;

  const result: ParsedGherkin = {
    feature: '',
    scenario: '',
    givenSteps: [],
    whenSteps: [],
    thenSteps: [],
  };

  const feature = ast?.feature;
  if (!feature) return result;

  result.feature = (feature.name ?? '').trim();

  // Walk children: find first non-Background scenario
  for (const child of feature.children ?? []) {
    const scenario = child.scenario;
    if (!scenario) continue;

    result.scenario = (scenario.name ?? '').trim();

    let lastKeywordGroup: 'given' | 'when' | 'then' | null = null;

    for (const step of scenario.steps ?? []) {
      const keyword = (step.keyword ?? '').trim().toLowerCase().replace(/\s+/g, '');
      const text = (step.text ?? '').trim();

      if (keyword === 'given' || keyword === '*') {
        lastKeywordGroup = 'given';
      } else if (keyword === 'when') {
        lastKeywordGroup = 'when';
      } else if (keyword === 'then') {
        lastKeywordGroup = 'then';
      } else if (keyword === 'and' || keyword === 'but') {
        // keep lastKeywordGroup
      }

      if (lastKeywordGroup === 'given') result.givenSteps.push(text);
      else if (lastKeywordGroup === 'when') result.whenSteps.push(text);
      else if (lastKeywordGroup === 'then') result.thenSteps.push(text);
    }

    break; // use first scenario only
  }

  return result;
}

function parseGherkinRegex(content: string): ParsedGherkin {
  const result: ParsedGherkin = {
    feature: '',
    scenario: '',
    givenSteps: [],
    whenSteps: [],
    thenSteps: [],
  };

  const featureMatch = content.match(/^\s*Feature:\s*(.+)/im);
  if (featureMatch) result.feature = featureMatch[1].trim();

  const scenarioMatch = content.match(/^\s*Scenario(?:\s*Outline)?:\s*(.+)/im);
  if (scenarioMatch) result.scenario = scenarioMatch[1].trim();

  let lastGroup: 'given' | 'when' | 'then' | null = null;
  const stepRegex = /^\s*(Given|When|Then|And|But|\*)\s+(.+)/gim;
  let match: RegExpExecArray | null;

  while ((match = stepRegex.exec(content)) !== null) {
    const kw = match[1].trim().toLowerCase();
    const text = match[2].trim();

    if (kw === 'given' || kw === '*') lastGroup = 'given';
    else if (kw === 'when') lastGroup = 'when';
    else if (kw === 'then') lastGroup = 'then';
    // and/but: keep lastGroup

    if (lastGroup === 'given') result.givenSteps.push(text);
    else if (lastGroup === 'when') result.whenSteps.push(text);
    else if (lastGroup === 'then') result.thenSteps.push(text);
  }

  return result;
}

// ── Embed text builder ────────────────────────────────────────────────────────

/**
 * Build a rich embedding text with When/Then positioned before Given
 * to exploit position-bias in embedding models.
 */
export function buildEmbedText(
  parsed: ParsedGherkin,
  tags: string[],
  metadata: MetadataEntry[],
): string {
  const strippedTags = tags.map(stripNamespace).filter(Boolean);

  const signalMetadata = metadata
    .filter((m) => SIGNAL_METADATA_KEYS.has(m.key.toLowerCase()))
    .map((m) => m.value)
    .filter(Boolean);

  const parts: string[] = [];

  if (parsed.scenario) parts.push(`Scenario: ${parsed.scenario}`);
  if (parsed.whenSteps.length) parts.push(`Action: ${parsed.whenSteps.join('. ')}`);
  if (parsed.thenSteps.length) parts.push(`Assertion: ${parsed.thenSteps.join('. ')}`);
  if (parsed.feature) parts.push(`Feature: ${parsed.feature}`);
  if (parsed.givenSteps.length) parts.push(`Context: ${parsed.givenSteps.join('. ')}`);
  if (strippedTags.length) parts.push(`Tags: ${strippedTags.join(', ')}`);
  if (signalMetadata.length) parts.push(`Metadata: ${signalMetadata.join(', ')}`);

  return parts.join('\n');
}

// ── When-step hashes ─────────────────────────────────────────────────────────

/**
 * Return MD5 hashes of When + Then step texts (lowercased + trimmed).
 * Stored per TC and used to compute bag Jaccard at query time.
 * Preserves duplicates (bag semantics) so "CX create ticket" × 2 counts twice.
 */
export function buildActionHashes(whenSteps: string[], thenSteps: string[]): string[] {
  return [...whenSteps, ...thenSteps].map((s) =>
    crypto.createHash('md5').update(s.toLowerCase().trim()).digest('hex'),
  );
}

/**
 * Bag Jaccard similarity on two multisets of when-step hashes.
 * intersection = sum of min(countA, countB) per element
 * union        = |a| + |b| - intersection
 */
export function bagJaccardSimilarity(a: string[], b: string[]): number {
  if (!a.length && !b.length) return 1;
  if (!a.length || !b.length) return 0;

  const countB = new Map<string, number>();
  for (const h of b) countB.set(h, (countB.get(h) ?? 0) + 1);

  let intersection = 0;
  const countA = new Map<string, number>();
  for (const h of a) countA.set(h, (countA.get(h) ?? 0) + 1);
  for (const [h, ca] of countA) {
    intersection += Math.min(ca, countB.get(h) ?? 0);
  }

  const union = a.length + b.length - intersection;
  return union === 0 ? 1 : intersection / union;
}

// ── Fingerprint ───────────────────────────────────────────────────────────────

/**
 * MD5 fingerprint of normalized When + Then steps.
 * Returns null if there are no action/assertion steps to fingerprint.
 */
export function generateFingerprint(
  whenSteps: string[],
  thenSteps: string[],
): string | null {
  if (!whenSteps.length && !thenSteps.length) return null;

  const normalized = [...whenSteps, ...thenSteps]
    .map((s) => s.toLowerCase().trim())
    .sort()
    .join('|');

  return crypto.createHash('md5').update(normalized).digest('hex');
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Strip namespace prefix from a tag name (e.g. "payment:auth" → "auth").
 */
export function stripNamespace(tag: string): string {
  const colonIdx = tag.indexOf(':');
  return colonIdx !== -1 ? tag.slice(colonIdx + 1) : tag;
}

/**
 * Build the tsvector weights payload: returns joined text per weight tier.
 * Returns empty string for missing sections so SQL coalesces safely.
 */
export function buildSearchVectorParts(
  parsed: ParsedGherkin,
  tags: string[],
): { titleA: string; whenB: string; thenB: string; givenC: string; tagsD: string } {
  return {
    titleA: parsed.scenario,
    whenB: parsed.whenSteps.join(' '),
    thenB: parsed.thenSteps.join(' '),
    givenC: parsed.givenSteps.join(' '),
    tagsD: tags.map(stripNamespace).join(' '),
  };
}
