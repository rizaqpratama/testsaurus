import * as JSZip from 'jszip';
import type { AllureReportOutcome } from '@testsaurus/shared';

type ZipEntry = {
  async(type: 'nodebuffer'): Promise<Buffer>;
  async(type: 'string'): Promise<string>;
};

export type ParsedAllureParameter = {
  name: string;
  value?: string;
  mode?: string;
  excluded?: boolean;
};

export type ParsedAllureAttachment = {
  name: string;
  source: string;
  type: string;
  size?: number;
};

export type ParsedAllureStep = {
  name: string;
  status: string;
  start?: number;
  stop?: number;
  message?: string | null;
  trace?: string | null;
  parameters: ParsedAllureParameter[];
  attachments: ParsedAllureAttachment[];
  steps: ParsedAllureStep[];
};

export type ParsedAllureScenario = {
  uuid: string;
  historyId: string | null;
  testCaseId: string | null;
  fullName: string | null;
  name: string;
  status: AllureReportOutcome;
  statusDetails: { message?: string; trace?: string; flaky?: boolean; muted?: boolean; known?: boolean } | null;
  start: number | null;
  stop: number | null;
  labels: { name: string; value: string }[];
  links: { name: string; url: string; type?: string }[];
  parameters: ParsedAllureParameter[];
  description: string | null;
  descriptionHtml?: string;
  steps: ParsedAllureStep[];
  attachments: ParsedAllureAttachment[];
  flags: { muted?: boolean; flaky?: boolean; known?: boolean };
};

export type ParsedAllureContainer = {
  uuid: string;
  name: string | null;
  children: string[];
  befores: ParsedAllureStep[];
  afters: ParsedAllureStep[];
};

export type ParsedAllureZip = {
  scenarios: ParsedAllureScenario[];
  containers: ParsedAllureContainer[];
  zipEntries: Map<string, ZipEntry>;
  environment: Record<string, string> | null;
  executor: Record<string, unknown> | null;
  hasAllureResults: boolean;
};

const HIDDEN_PARAM_NAMES = new Set(['nv_context', 'tcRefId', 'testsaurus.ref', 'testCaseId']);

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function normalizeAllureOutcome(status: string | undefined): AllureReportOutcome {
  switch ((status ?? 'unknown').toLowerCase()) {
    case 'passed':
      return 'passed';
    case 'failed':
      return 'failed';
    case 'broken':
      return 'broken';
    case 'skipped':
      return 'skipped';
    default:
      return 'unknown';
  }
}

function parseParameters(raw: unknown): ParsedAllureParameter[] {
  const out: ParsedAllureParameter[] = [];
  for (const entry of asArray<Record<string, unknown>>(raw)) {
    const name = typeof entry.name === 'string' ? entry.name : '';
    if (!name || HIDDEN_PARAM_NAMES.has(name)) continue;
    const mode = typeof entry.mode === 'string' ? entry.mode : undefined;
    const excluded = entry.excluded === true || mode === 'hidden';
    if (excluded) continue;
    const param: ParsedAllureParameter = { name, mode, excluded: false };
    if (mode === 'masked') {
      out.push(param);
      continue;
    }
    if (typeof entry.value === 'string') param.value = entry.value;
    out.push(param);
  }
  return out;
}

function parseAttachments(raw: unknown): ParsedAllureAttachment[] {
  const out: ParsedAllureAttachment[] = [];
  for (const entry of asArray<Record<string, unknown>>(raw)) {
    if (typeof entry.source !== 'string' || typeof entry.type !== 'string') continue;
    out.push({
      name: typeof entry.name === 'string' ? entry.name : entry.source,
      source: entry.source,
      type: entry.type,
      size: typeof entry.size === 'number' ? entry.size : undefined,
    });
  }
  return out;
}

function parseSteps(raw: unknown): ParsedAllureStep[] {
  const out: ParsedAllureStep[] = [];
  for (const entry of asArray<Record<string, unknown>>(raw)) {
    if (typeof entry.name !== 'string' || !entry.name.trim()) continue;
    const details = entry.statusDetails as Record<string, unknown> | undefined;
    out.push({
      name: entry.name.trim(),
      status: typeof entry.status === 'string' ? entry.status : 'unknown',
      start: typeof entry.start === 'number' ? entry.start : undefined,
      stop: typeof entry.stop === 'number' ? entry.stop : undefined,
      message: typeof details?.message === 'string' ? details.message : null,
      trace: typeof details?.trace === 'string' ? details.trace : null,
      parameters: parseParameters(entry.parameters),
      attachments: parseAttachments(entry.attachments),
      steps: parseSteps(entry.steps),
    });
  }
  return out;
}

function parseScenario(data: Record<string, unknown>): ParsedAllureScenario | null {
  const uuid = typeof data.uuid === 'string' ? data.uuid : '';
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!uuid || !name) return null;
  const details = data.statusDetails as Record<string, unknown> | undefined;
  const flags = {
    muted: details?.muted === true,
    flaky: details?.flaky === true,
    known: details?.known === true,
  };
  let description: string | null = null;
  if (typeof data.description === 'string' && data.description.trim()) {
    description = data.description.trim();
  }
  return {
    uuid,
    historyId: typeof data.historyId === 'string' ? data.historyId : null,
    testCaseId: typeof data.testCaseId === 'string' ? data.testCaseId : null,
    fullName: typeof data.fullName === 'string' ? data.fullName : null,
    name,
    status: normalizeAllureOutcome(typeof data.status === 'string' ? data.status : undefined),
    statusDetails: details
      ? {
          message: typeof details.message === 'string' ? details.message : undefined,
          trace: typeof details.trace === 'string' ? details.trace : undefined,
          flaky: flags.flaky,
          muted: flags.muted,
          known: flags.known,
        }
      : null,
    start: typeof data.start === 'number' ? data.start : null,
    stop: typeof data.stop === 'number' ? data.stop : null,
    labels: asArray<Record<string, unknown>>(data.labels)
      .filter((l) => typeof l.name === 'string' && typeof l.value === 'string')
      .map((l) => ({ name: l.name as string, value: l.value as string })),
    links: asArray<Record<string, unknown>>(data.links)
      .filter((l) => typeof l.name === 'string' && typeof l.url === 'string')
      .map((l) => ({
        name: l.name as string,
        url: l.url as string,
        type: typeof l.type === 'string' ? l.type : undefined,
      })),
    parameters: parseParameters(data.parameters),
    description,
    descriptionHtml: typeof data.descriptionHtml === 'string' ? data.descriptionHtml : undefined,
    steps: parseSteps(data.steps),
    attachments: parseAttachments(data.attachments),
    flags,
  };
}

function parseContainer(data: Record<string, unknown>): ParsedAllureContainer | null {
  const uuid = typeof data.uuid === 'string' ? data.uuid : '';
  if (!uuid) return null;
  return {
    uuid,
    name: typeof data.name === 'string' ? data.name : null,
    children: asArray<string>(data.children).filter((c) => typeof c === 'string'),
    befores: parseSteps(data.befores),
    afters: parseSteps(data.afters),
  };
}

function parseEnvironmentProperties(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;
    out[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
  return out;
}

function findZipEntry(zipEntries: Map<string, ZipEntry>, suffix: string): ZipEntry | undefined {
  if (zipEntries.has(suffix)) return zipEntries.get(suffix);
  const key = [...zipEntries.keys()].find((k) => k.endsWith(suffix));
  return key ? zipEntries.get(key) : undefined;
}

function zipLibrary(): { loadAsync(buffer: Buffer): Promise<{ files: Record<string, ZipEntry & { dir: boolean }> }> } {
  const imported = JSZip as { loadAsync?: (buffer: Buffer) => Promise<{ files: Record<string, ZipEntry & { dir: boolean }> }>; default?: { loadAsync(buffer: Buffer): Promise<{ files: Record<string, ZipEntry & { dir: boolean }> }> } };
  return imported.loadAsync ? imported as { loadAsync(buffer: Buffer): Promise<{ files: Record<string, ZipEntry & { dir: boolean }> }> } : imported.default!;
}

export async function parseAllureZip(buffer: Buffer): Promise<ParsedAllureZip> {
  const zip = await zipLibrary().loadAsync(buffer);
  const zipEntries = new Map<string, ZipEntry>();
  for (const [path, file] of Object.entries(zip.files)) {
    if (!file.dir) zipEntries.set(path, file);
  }

  const scenarios: ParsedAllureScenario[] = [];
  const containers: ParsedAllureContainer[] = [];
  let hasAllureResults = false;

  for (const [path, file] of zipEntries) {
    if (path.endsWith('-result.json')) {
      hasAllureResults = true;
      try {
        const data = JSON.parse((await file.async('string')) as string) as Record<string, unknown>;
        const scenario = parseScenario(data);
        if (scenario) scenarios.push(scenario);
      } catch {
        // skip malformed
      }
    } else if (path.endsWith('-container.json')) {
      try {
        const data = JSON.parse((await file.async('string')) as string) as Record<string, unknown>;
        const container = parseContainer(data);
        if (container) containers.push(container);
      } catch {
        // skip
      }
    }
  }

  let environment: Record<string, string> | null = null;
  const envProps = findZipEntry(zipEntries, 'environment.properties');
  if (envProps) {
    environment = parseEnvironmentProperties(await envProps.async('string'));
  } else {
    const envJson = findZipEntry(zipEntries, 'environment.json');
    if (envJson) {
      try {
        environment = JSON.parse(await envJson.async('string')) as Record<string, string>;
      } catch {
        environment = null;
      }
    }
  }

  let executor: Record<string, unknown> | null = null;
  const execJson = findZipEntry(zipEntries, 'executor.json');
  if (execJson) {
    try {
      executor = JSON.parse(await execJson.async('string')) as Record<string, unknown>;
    } catch {
      executor = null;
    }
  }

  return { scenarios, containers, zipEntries, environment, executor, hasAllureResults };
}

export function labelValue(labels: { name: string; value: string }[], name: string): string | null {
  const hit = labels.find((l) => l.name === name);
  return hit?.value ?? null;
}
