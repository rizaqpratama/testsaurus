import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import JSZip = require('jszip');
import type {
  AllureOutcome,
  ReportAttachment,
  ReportFixture,
  ReportLabel,
  ReportParameter,
  ReportScenarioDetail,
  ReportScenarioSummary,
  ReportStep,
} from '@testsaurus/shared';

export interface AllureMappingItem {
  id: number;
  testCaseId: number;
  tcRefId: string | null;
  title: string;
}

export interface ParsedAllureAsset {
  id: string;
  sourcePath: string;
  mimeType: string;
  buffer: Buffer;
}

export interface ParsedAllureReportZip {
  scenarios: ReportScenarioDetail[];
  assets: ParsedAllureAsset[];
  diagnostics: string[];
  hasAllure: boolean;
}

const MAX_COMPRESSED_BYTES = 100 * 1024 * 1024;
const MAX_ENTRIES = 10_000;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;
const MAX_ENTRY_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 256 * 1024;
const MAX_IMPORT_METADATA_BYTES = 64 * 1024;
const MAX_ASSET_BYTES = 32 * 1024 * 1024;
const MAX_ACTUAL_EXTRACTION_BYTES = 512 * 1024 * 1024;
const MAX_PATH_DEPTH = 16;
const MAX_TREE_DEPTH = 32;
const MAX_TREE_NODES = 5_000;
const MAX_DIAGNOSTICS = 500;
const MAX_PUBLIC_TEXT = 20_000;
const GENERATED_ALLURE_IMPORT_DIAGNOSTIC = 'Imported generated Allure report: original result UUIDs, parameter display modes and fixture relationships may be unavailable.';

interface ZipEntryMetadata {
  path: string;
  sanitizedPath: string;
  directory: boolean;
  compressedSize: number;
  uncompressedSize: number;
}

interface BundleSource {
  id: string;
  resultsDir: string;
  carriedOver?: boolean;
  resultEntries: ZipEntryMetadata[];
  containerEntries: ZipEntryMetadata[];
}

interface ExtractionState {
  totalBytes: number;
}

interface ParsedRecord {
  sourcePath: string;
  bundleId: string;
  rawDigest: string;
  originalUuid: string | null;
  retryIdentity: string | null;
  conflictingUuid: boolean;
  detail: ReportScenarioDetail;
  bundle?: BundleSource;
  containerLinks?: Map<string, ParsedContainer[]>;
}

interface ParsedContainer {
  sourcePath: string;
  uuid: string | null;
  children: string[];
  befores: unknown[];
  afters: unknown[];
  digest: string;
}

interface AssetContext {
  entriesByPath: Map<string, ZipEntryMetadata>;
  zipFiles: Record<string, JSZip.JSZipObject>;
  extracted: ExtractionState;
  assetsById: Map<string, ParsedAllureAsset>;
  diagnostics: string[];
}

export async function parseAllureReportZip(
  buffer: Buffer,
  mappingItems: AllureMappingItem[],
): Promise<ParsedAllureReportZip> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > MAX_COMPRESSED_BYTES) {
    throw new Error('Allure ZIP exceeds the compressed archive size limit or is empty.');
  }

  const inventory = inspectZipCentralDirectory(buffer);
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer, { checkCRC32: false, createFolders: false });
  } catch {
    throw new Error('Allure ZIP is invalid or could not be opened.');
  }

  const zipFiles = zip.files as Record<string, JSZip.JSZipObject>;
  if (Object.keys(zipFiles).length !== inventory.length) {
    throw new Error('Allure ZIP contains duplicate or ambiguous entry paths.');
  }

  const entriesByPath = new Map<string, ZipEntryMetadata>();
  for (const entry of inventory) {
    const zipPath = entry.directory ? `${entry.sanitizedPath}/` : entry.sanitizedPath;
    const file = zipFiles[zipPath];
    if (!file || file.name !== zipPath || (!entry.directory && file.unsafeOriginalName !== entry.path)) {
      throw new Error('Allure ZIP contains duplicate or ambiguous entry paths.');
    }
    entriesByPath.set(entry.path, entry);
  }

  const diagnostics: string[] = [];
  const extracted: ExtractionState = { totalBytes: 0 };
  const manifestEntry = entriesByPath.get('nv_reports/testsaurus/manifest.json');
  const manifestBundles = manifestEntry && !manifestEntry.directory
    ? await readManifestBundles(manifestEntry, zipFiles, extracted, diagnostics)
    : null;
  const importMetadata = entriesByPath.get('nv_reports/testsaurus-import.json');
  if (importMetadata && !importMetadata.directory) {
    await readGeneratedImportMetadata(importMetadata, zipFiles, extracted, diagnostics);
  }
  const sourceBundles = chooseSourceBundles(entriesByPath, manifestBundles, diagnostics);
  const hasAllure = sourceBundles.some((bundle) => bundle.resultEntries.length > 0);
  if (!hasAllure) diagnostics.push('No Allure result files were found in the ZIP.');

  const context: AssetContext = {
    entriesByPath,
    zipFiles,
    extracted,
    assetsById: new Map(),
    diagnostics,
  };

  const records: ParsedRecord[] = [];
  for (const bundle of sourceBundles) {
    const containers = await parseContainers(bundle, context);
    const containerLinks = buildContainerLinks(bundle, containers, diagnostics);
    const results = await parseBundleResults(bundle, context, mappingItems, containerLinks);
    records.push(...results);
  }

  const scenarios = groupRetries(records, diagnostics);
  return {
    scenarios,
    assets: [...context.assetsById.values()].sort((a, b) => a.id.localeCompare(b.id)),
    diagnostics: uniqueDiagnostics(diagnostics),
    hasAllure,
  };
}

async function readGeneratedImportMetadata(
  entry: ZipEntryMetadata,
  zipFiles: Record<string, JSZip.JSZipObject>,
  extracted: ExtractionState,
  diagnostics: string[],
): Promise<void> {
  if (entry.uncompressedSize > MAX_IMPORT_METADATA_BYTES) {
    diagnostics.push('Generated Allure import metadata exceeds the size limit and was ignored.');
    return;
  }
  try {
    const bytes = await readEntryBounded(zipFiles[entry.path], MAX_IMPORT_METADATA_BYTES, extracted);
    const metadata = JSON.parse(bytes.toString('utf8')) as Record<string, unknown>;
    if (metadata?.kind === 'generated-allure-report' && metadata.version === 1) {
      diagnostics.push(GENERATED_ALLURE_IMPORT_DIAGNOSTIC);
    }
  } catch {
    diagnostics.push('Generated Allure import metadata is malformed and was ignored.');
  }
}

function inspectZipCentralDirectory(buffer: Buffer): ZipEntryMetadata[] {
  const eocd = findEndOfCentralDirectory(buffer);
  if (eocd < 0) throw new Error('Allure ZIP is invalid or unsupported.');

  const diskNumber = buffer.readUInt16LE(eocd + 4);
  const centralDisk = buffer.readUInt16LE(eocd + 6);
  const entriesOnDisk = buffer.readUInt16LE(eocd + 8);
  const entryCount = buffer.readUInt16LE(eocd + 10);
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  const commentLength = buffer.readUInt16LE(eocd + 20);

  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount ||
      entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff ||
      eocd + 22 + commentLength !== buffer.length || entryCount > MAX_ENTRIES ||
      centralOffset + centralSize !== eocd) {
    throw new Error('Allure ZIP has unsupported structure or exceeds the entry limit.');
  }

  const entries: ZipEntryMetadata[] = [];
  const sanitizedPaths = new Set<string>();
  let offset = centralOffset;
  let totalUncompressed = 0;
  let compressedTotal = 0;

  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > centralOffset + centralSize || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('Allure ZIP central directory is malformed.');
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const fileNameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const fileCommentLength = buffer.readUInt16LE(offset + 32);
    const diskStart = buffer.readUInt16LE(offset + 34);
    const externalAttributes = buffer.readUInt32LE(offset + 38);
    const dataOffset = offset + 46;
    const entryEnd = dataOffset + fileNameLength + extraLength + fileCommentLength;
    if (entryEnd > centralOffset + centralSize || diskStart !== 0 ||
        compressedSize === 0xffffffff || uncompressedSize === 0xffffffff ||
        (flags & 0x0001) !== 0) {
      throw new Error('Allure ZIP contains an unsupported or malformed entry.');
    }

    const rawName = buffer.subarray(dataOffset, dataOffset + fileNameLength);
    const extra = buffer.subarray(dataOffset + fileNameLength, dataOffset + fileNameLength + extraLength);
    const decodedName = decodeZipEntryName(rawName, flags, extra);
    const trailingSlash = decodedName.endsWith('/');
    const dosDirectory = (externalAttributes & 0x10) !== 0;
    const unixFileType = (externalAttributes >>> 16) & 0xf000;
    const directory = trailingSlash || dosDirectory || unixFileType === 0x4000;
    if (directory && !trailingSlash) throw new Error('Allure ZIP contains an unsafe directory path.');
    const sanitizedPath = validateArchivePath(decodedName, directory);
    const duplicateKey = sanitizedPath;
    if (sanitizedPaths.has(duplicateKey)) {
      throw new Error('Allure ZIP contains duplicate sanitized entry paths.');
    }
    sanitizedPaths.add(duplicateKey);

    if (!directory && uncompressedSize > MAX_ENTRY_UNCOMPRESSED_BYTES) {
      throw new Error('Allure ZIP contains an entry above the per-entry size limit.');
    }
    totalUncompressed += uncompressedSize;
    compressedTotal += compressedSize;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES || compressedTotal > buffer.length) {
      throw new Error('Allure ZIP exceeds the archive extraction limits.');
    }

    entries.push({
      path: decodedName,
      sanitizedPath,
      directory,
      compressedSize,
      uncompressedSize,
    });
    offset = entryEnd;
  }

  if (offset !== centralOffset + centralSize) throw new Error('Allure ZIP central directory is malformed.');
  return entries;
}

function findEndOfCentralDirectory(buffer: Buffer): number {
  const minOffset = Math.max(0, buffer.length - 22 - 0xffff);
  for (let offset = buffer.length - 22; offset >= minOffset; offset -= 1) {
    if (buffer.readUInt32LE(offset) !== 0x06054b50) continue;
    const commentLength = buffer.readUInt16LE(offset + 20);
    if (offset + 22 + commentLength === buffer.length) return offset;
  }
  return -1;
}

function decodeZipEntryName(rawName: Buffer, flags: number, extra: Buffer): string {
  let source = rawName;
  if ((flags & 0x0800) === 0) {
    const unicodePath = readUnicodePathExtra(rawName, extra);
    if (unicodePath) source = unicodePath;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(source);
  } catch {
    throw new Error('Allure ZIP contains a filename with invalid text encoding.');
  }
}

function readUnicodePathExtra(rawName: Buffer, extra: Buffer): Buffer | null {
  let offset = 0;
  while (offset + 4 <= extra.length) {
    const tag = extra.readUInt16LE(offset);
    const length = extra.readUInt16LE(offset + 2);
    offset += 4;
    if (offset + length > extra.length) return null;
    if (tag === 0x7075 && length >= 5 && extra[offset] === 1 &&
        extra.readUInt32LE(offset + 1) === crc32(rawName)) {
      const value = extra.subarray(offset + 5, offset + length);
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(value);
        return value;
      } catch {
        throw new Error('Allure ZIP contains a filename with invalid text encoding.');
      }
    }
    offset += length;
  }
  return null;
}

let crcTable: Uint32Array | null = null;
function crc32(bytes: Buffer): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let index = 0; index < 256; index += 1) {
      let value = index;
      for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
      crcTable[index] = value >>> 0;
    }
  }
  let value = 0xffffffff;
  for (const byte of bytes) value = (crcTable[(value ^ byte) & 0xff] ^ (value >>> 8)) >>> 0;
  return (value ^ 0xffffffff) >>> 0;
}

function validateArchivePath(path: string, directory: boolean): string {
  if (!path || path.length > 2_048 || path.startsWith('/') || path.includes('\\') ||
      /[\u0000-\u001f\u007f]/u.test(path) || /^[a-z]:/iu.test(path)) {
    throw new Error('Allure ZIP contains an unsafe entry path.');
  }
  const withoutTrailingSlash = directory ? path.slice(0, -1) : path;
  if (!withoutTrailingSlash || (!directory && path.endsWith('/'))) {
    throw new Error('Allure ZIP contains an unsafe entry path.');
  }
  const parts = withoutTrailingSlash.split('/');
  if (parts.length > MAX_PATH_DEPTH || parts.some((part) => !part || part === '.' || part === '..' ||
      part.length > 255 || part.includes(':'))) {
    throw new Error('Allure ZIP contains an unsafe entry path.');
  }
  return parts.join('/');
}

async function readManifestBundles(
  manifest: ZipEntryMetadata,
  zipFiles: Record<string, JSZip.JSZipObject>,
  extracted: ExtractionState,
  diagnostics: string[],
): Promise<Array<{ id: string; resultsDir: string; carriedOver: boolean }> | null> {
  if (manifest.uncompressedSize > MAX_MANIFEST_BYTES) {
    diagnostics.push('The Allure bundle manifest exceeds the size limit; legacy result discovery was used.');
    return null;
  }
  try {
    const buffer = await readEntryBounded(zipFiles[manifest.path], MAX_MANIFEST_BYTES, extracted);
    const parsed = JSON.parse(buffer.toString('utf8')) as Record<string, unknown>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.bundles) || parsed.bundles.length > 500) {
      diagnostics.push('The Allure bundle manifest is unsupported; legacy result discovery was used.');
      return null;
    }
    const result: Array<{ id: string; resultsDir: string; carriedOver: boolean }> = [];
    const seenIds = new Set<string>();
    const seenDirs = new Set<string>();
    for (const value of parsed.bundles) {
      const item = value as Record<string, unknown>;
      const rawId = typeof item?.id === 'string' ? item.id.trim() : '';
      const rawDir = typeof item?.resultsDir === 'string' ? item.resultsDir.trim() : '';
      if (!rawId || rawId.length > 200 || !rawDir || rawDir.endsWith('//')) {
        diagnostics.push('An invalid bundle entry in the Allure manifest was ignored.');
        continue;
      }
      const id = rawId.replace(/[^A-Za-z0-9._:-]/gu, '_');
      let resultsDir: string;
      try {
        resultsDir = validateArchivePath(rawDir.endsWith('/') ? rawDir : `${rawDir}/`, true);
      } catch {
        diagnostics.push('An unsafe results directory in the Allure manifest was ignored.');
        continue;
      }
      if (!resultsDir.startsWith('nv_reports/testsaurus/bundles/')) {
        diagnostics.push('A noncanonical results directory in the Allure manifest was ignored.');
        continue;
      }
      if (seenIds.has(id) || seenDirs.has(resultsDir)) {
        diagnostics.push('A duplicate bundle id or results directory in the Allure manifest was ignored.');
        continue;
      }
      seenIds.add(id);
      seenDirs.add(resultsDir);
      const carriedOver = asObject(item.provenance).state === 'carried_over_or_mixed';
      result.push({ id, resultsDir, carriedOver });
    }
    return result;
  } catch {
    diagnostics.push('The Allure bundle manifest could not be read; legacy result discovery was used.');
    return null;
  }
}

function chooseSourceBundles(
  entries: Map<string, ZipEntryMetadata>,
  manifestBundles: Array<{ id: string; resultsDir: string; carriedOver: boolean }> | null,
  diagnostics: string[],
): BundleSource[] {
  const files = [...entries.values()].filter((entry) => !entry.directory);
  const isResult = (path: string) => path.endsWith('-result.json');
  const isContainer = (path: string) => path.endsWith('-container.json');

  if (manifestBundles) {
    const canonical: BundleSource[] = [];
    const acceptedDirs: string[] = [];
    for (const bundle of manifestBundles) {
      if (acceptedDirs.some((dir) => bundle.resultsDir.startsWith(`${dir}/`) || dir.startsWith(`${bundle.resultsDir}/`))) {
        diagnostics.push('Overlapping bundle results directories in the Allure manifest were ignored.');
        continue;
      }
      const prefix = `${bundle.resultsDir}/`;
      const resultEntries = files.filter((entry) => entry.path.startsWith(prefix) && isResult(entry.path));
      if (!resultEntries.length) {
        diagnostics.push(`Allure bundle "${bundle.id}" has no result files.`);
        continue;
      }
      acceptedDirs.push(bundle.resultsDir);
      if (bundle.carriedOver) diagnostics.push('carried_over_evidence');
      canonical.push({
        id: bundle.id,
        resultsDir: bundle.resultsDir,
        carriedOver: bundle.carriedOver,
        resultEntries: resultEntries.sort((a, b) => a.path.localeCompare(b.path)),
        containerEntries: files.filter((entry) => entry.path.startsWith(prefix) && isContainer(entry.path))
          .sort((a, b) => a.path.localeCompare(b.path)),
      });
    }
    if (canonical.length) {
      const selected = new Set(canonical.flatMap((bundle) => bundle.resultEntries.map((entry) => entry.path)));
      if (files.some((entry) => isResult(entry.path) && !selected.has(entry.path))) {
        diagnostics.push('Legacy Allure copies were ignored in favor of the manifest bundles.');
      }
      return canonical;
    }
  }

  const resultDirs = new Set(files.filter((entry) => isResult(entry.path)).map((entry) => parentDirectory(entry.path)));
  return [...resultDirs].sort((a, b) => a.localeCompare(b)).map((dir) => {
    const prefix = dir ? `${dir}/` : '';
    const resultEntries = files.filter((entry) => parentDirectory(entry.path) === dir && isResult(entry.path))
      .sort((a, b) => a.path.localeCompare(b.path));
    return {
      id: `legacy:${dir || 'root'}`,
      resultsDir: dir,
      resultEntries,
      containerEntries: files.filter((entry) => entry.path.startsWith(prefix) && isContainer(entry.path))
        .sort((a, b) => a.path.localeCompare(b.path)),
    };
  });
}

function parentDirectory(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '' : path.slice(0, index);
}

async function parseContainers(bundle: BundleSource, context: AssetContext): Promise<ParsedContainer[]> {
  const parsed: ParsedContainer[] = [];
  for (const entry of bundle.containerEntries) {
    if (entry.uncompressedSize > MAX_JSON_BYTES) {
      context.diagnostics.push(`Allure container "${entry.path}" exceeds the JSON size limit and was skipped.`);
      continue;
    }
    try {
      const bytes = await readEntryBounded(context.zipFiles[entry.path], MAX_JSON_BYTES, context.extracted);
      const raw = JSON.parse(bytes.toString('utf8')) as Record<string, unknown>;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('invalid container');
      if (asArray(raw.children).length > MAX_TREE_NODES || asArray(raw.befores).length > MAX_TREE_NODES ||
          asArray(raw.afters).length > MAX_TREE_NODES) {
        context.diagnostics.push(`Allure container "${entry.path}" exceeded a child or fixture limit; excess entries were omitted.`);
      }
      parsed.push({
        sourcePath: entry.path,
        uuid: boundedId(raw.uuid),
        children: stringArray(raw.children),
        befores: boundedArray(raw.befores),
        afters: boundedArray(raw.afters),
        digest: sha256(bytes),
      });
    } catch {
      context.diagnostics.push(`Allure container "${entry.path}" is malformed or could not be extracted.`);
    }
  }
  return parsed;
}

function buildContainerLinks(
  bundle: BundleSource,
  containers: ParsedContainer[],
  diagnostics: string[],
): Map<string, ParsedContainer[]> {
  const byUuid = new Map<string, ParsedContainer[]>();
  for (const container of containers) {
    if (!container.uuid) continue;
    const group = byUuid.get(container.uuid) ?? [];
    group.push(container);
    byUuid.set(container.uuid, group);
  }
  const ambiguous = new Set<string>();
  const accepted: ParsedContainer[] = [];
  for (const [uuid, group] of byUuid) {
    const unique = new Map(group.map((item) => [item.digest, item]));
    if (unique.size > 1) {
      ambiguous.add(uuid);
      diagnostics.push(`Conflicting Allure containers share UUID "${uuid}" in bundle "${bundle.id}"; fixtures were left unlinked.`);
      continue;
    }
    accepted.push([...unique.values()].sort((a, b) => a.sourcePath.localeCompare(b.sourcePath))[0]);
  }
  for (const container of containers.filter((item) => !item.uuid)) accepted.push(container);

  const links = new Map<string, ParsedContainer[]>();
  for (const container of accepted) {
    for (const child of container.children) {
      if (ambiguous.has(container.uuid ?? '')) continue;
      const group = links.get(child) ?? [];
      group.push(container);
      links.set(child, group);
    }
  }
  return links;
}

async function parseBundleResults(
  bundle: BundleSource,
  context: AssetContext,
  mappingItems: AllureMappingItem[],
  containerLinks: Map<string, ParsedContainer[]>,
): Promise<ParsedRecord[]> {
  const parsed: ParsedRecord[] = [];
  for (const entry of bundle.resultEntries) {
    if (entry.uncompressedSize > MAX_JSON_BYTES) {
      context.diagnostics.push(`Allure result "${entry.path}" exceeds the JSON size limit and was skipped.`);
      continue;
    }
    let bytes: Buffer;
    let raw: Record<string, unknown>;
    try {
      bytes = await readEntryBounded(context.zipFiles[entry.path], MAX_JSON_BYTES, context.extracted);
      raw = JSON.parse(bytes.toString('utf8')) as Record<string, unknown>;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('invalid result');
    } catch {
      context.diagnostics.push(`Allure result "${entry.path}" is malformed or could not be extracted.`);
      continue;
    }

    const uuid = boundedId(raw.uuid);
    const name = cleanText(raw.name, 2_000) || 'Unnamed Allure scenario';
    const parameters = normalizeParameters(raw.parameters);
    const mapping = matchMapping(raw.labels, mappingItems);
    const recordDiagnostics: string[] = [];
    if (bundle.carriedOver) recordDiagnostics.push('carried_over_evidence');
    if (!uuid) recordDiagnostics.push('The Allure result has no valid UUID; retry grouping is unavailable.');
    if (!boundedId(raw.historyId)) recordDiagnostics.push('The Allure result has no valid historyId; retry grouping is unavailable.');
    if (asArray(raw.parameters).length > MAX_TREE_NODES) {
      recordDiagnostics.push('Allure parameters exceeded the report limit; excess entries were omitted and retry grouping is unavailable.');
    }
    if (mapping.mapping !== 'matched') {
      recordDiagnostics.push(mapping.mapping === 'ambiguous'
        ? 'The Allure reference matches more than one selected test case.'
        : 'No selected test case matches this Allure result reference.');
    }
    const details = asObject(raw.statusDetails);
    const labels = normalizeLabels(raw.labels);
    preserveFlagLabel(labels, 'known', details.known ?? raw.known);
    const record: ReportScenarioDetail = {
      id: stableId('scenario', bundle.id, entry.path, uuid ?? ''),
      name,
      fullName: cleanText(raw.fullName, 4_000) || null,
      uuid,
      historyId: boundedId(raw.historyId),
      bundle: bundle.id,
      status: normalizeOutcome(raw.status),
      ...timing(raw.start, raw.stop),
      suite: suitePath(labels),
      tags: labels.filter((label) => label.name === 'tag').map((label) => label.value),
      parameters,
      mapping: mapping.mapping,
      testCaseId: mapping.testCaseId,
      tcRefId: mapping.tcRefId,
      attemptCount: 1,
      flaky: boolValue(details.flaky) || labelFlag(labels, 'flaky'),
      muted: boolValue(details.muted) || boolValue(raw.muted) || labelFlag(labels, 'muted'),
      description: safeDescription(raw.description, raw.descriptionHtml),
      labels,
      links: normalizeLinks(raw.links),
      message: cleanText(details.message, MAX_PUBLIC_TEXT) || null,
      trace: cleanText(details.trace, MAX_PUBLIC_TEXT) || null,
      steps: [],
      fixtures: [],
      attachments: [],
      attempts: [],
      diagnostics: recordDiagnostics,
    };

    const stepCounter = { count: 0, warned: false, depthWarned: false };
    record.steps = await parseStepList(
      raw.steps,
      bundle,
      entry.path,
      uuid,
      'result',
      [],
      stepCounter,
      context,
    );
    record.attachments = await parseAttachments(
      raw.attachments,
      bundle,
      entry.path,
      'result',
      context,
    );

    const paramIdentity = parameterIdentity(raw.parameters);
    const historyId = boundedId(raw.historyId);
    parsed.push({
      sourcePath: entry.path,
      bundleId: bundle.id,
      rawDigest: sha256(bytes),
      originalUuid: uuid,
      retryIdentity: uuid && historyId && paramIdentity ? stableId('retry', bundle.id, historyId, paramIdentity) : null,
      conflictingUuid: false,
      detail: record,
      bundle,
      containerLinks,
    });
  }
  const deduped = deduplicateResults(parsed, context.diagnostics);
  for (const record of deduped) {
    if (record.conflictingUuid || !record.originalUuid || !record.bundle || !record.containerLinks) continue;
    for (const container of record.containerLinks.get(record.originalUuid) ?? []) {
      record.detail.fixtures.push(...await parseFixtures(container, record.bundle, record.originalUuid, context));
    }
  }
  return deduped;
}

function deduplicateResults(records: ParsedRecord[], diagnostics: string[]): ParsedRecord[] {
  const byUuid = new Map<string, ParsedRecord[]>();
  for (const record of records) {
    if (!record.originalUuid) continue;
    const key = `${record.bundleId}\u0000${record.originalUuid}`;
    const group = byUuid.get(key) ?? [];
    group.push(record);
    byUuid.set(key, group);
  }

  const removed = new Set<ParsedRecord>();
  for (const [key, group] of byUuid) {
    if (group.length < 2) continue;
    const byContent = new Map<string, ParsedRecord[]>();
    for (const record of group) {
      const sameContent = byContent.get(record.rawDigest) ?? [];
      sameContent.push(record);
      byContent.set(record.rawDigest, sameContent);
    }
    const representatives: ParsedRecord[] = [];
    for (const copies of byContent.values()) {
      const orderedCopies = [...copies].sort((a, b) => a.sourcePath.localeCompare(b.sourcePath));
      const kept = orderedCopies[0];
      representatives.push(kept);
      for (const duplicate of orderedCopies.slice(1)) removed.add(duplicate);
      if (orderedCopies.length > 1) {
        kept.detail.diagnostics.push('An identical Allure result UUID appeared more than once in this bundle; duplicate source entries were deduplicated.');
        diagnostics.push(`Identical Allure result UUID "${kept.originalUuid}" appeared more than once in bundle "${kept.bundleId}"; duplicate source entries were deduplicated.`);
      }
    }
    if (representatives.length === 1) {
      const kept = representatives[0];
      if (group.length > 1 && !kept.detail.diagnostics.some((item) => item.includes('duplicate source entries were deduplicated'))) {
        kept.detail.diagnostics.push('An identical Allure result UUID appeared more than once in this bundle; duplicate source entries were deduplicated.');
      }
      continue;
    }
    for (const record of representatives) {
      record.conflictingUuid = true;
      record.retryIdentity = null;
      record.detail.diagnostics.push('Conflicting Allure result content shares this UUID; records were kept separate and fixtures were not linked.');
    }
    const [, uuid] = key.split('\u0000');
    diagnostics.push(`Conflicting Allure result content shares UUID "${uuid}" in bundle "${group[0].bundleId}".`);
  }
  return records.filter((record) => !removed.has(record));
}

function groupRetries(records: ParsedRecord[], diagnostics: string[]): ReportScenarioDetail[] {
  const groups = new Map<string, ParsedRecord[]>();
  for (const record of records) {
    const key = record.retryIdentity ?? `single:${record.bundleId}:${record.sourcePath}`;
    const group = groups.get(key) ?? [];
    group.push(record);
    groups.set(key, group);
  }

  const scenarios: ReportScenarioDetail[] = [];
  for (const group of groups.values()) {
    const ordered = [...group].sort(compareAttempts);
    const final = ordered[ordered.length - 1];
    const statuses = new Set(ordered.map((record) => record.detail.status));
    const flaky = ordered.some((record) => record.detail.flaky) ||
      (statuses.has('passed') && (statuses.has('failed') || statuses.has('broken')));
    const muted = ordered.some((record) => record.detail.muted);
    const known = ordered.some((record) => labelFlag(record.detail.labels, 'known'));
    const hasMissingTimestamp = ordered.length > 1 && ordered.some((record) => record.detail.start == null);

    final.detail.attemptCount = ordered.length;
    final.detail.flaky = flaky;
    final.detail.muted = muted;
    final.detail.attempts = ordered.map((record) => ({
      ...toSummary(record.detail, 1, record.detail.flaky, record.detail.muted),
      message: record.detail.message, trace: record.detail.trace,
      steps: record.detail.steps, fixtures: record.detail.fixtures, attachments: record.detail.attachments,
    }));
    if (known) preserveFlagLabel(final.detail.labels, 'known', true);
    if (hasMissingTimestamp) {
      const diagnostic = 'One or more retry attempts lack a start time; source-path ordering was used where timestamps were unavailable.';
      final.detail.diagnostics.push(diagnostic);
      diagnostics.push(`${diagnostic} Bundle "${final.bundleId}", scenario "${final.detail.name}".`);
    }
    scenarios.push(final.detail);
  }
  return scenarios.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

function compareAttempts(a: ParsedRecord, b: ParsedRecord): number {
  const aTime = a.detail.start;
  const bTime = b.detail.start;
  if (aTime != null && bTime != null && aTime !== bTime) return aTime - bTime;
  if (aTime != null && bTime == null) return -1;
  if (aTime == null && bTime != null) return 1;
  return a.sourcePath.localeCompare(b.sourcePath);
}

function toSummary(
  detail: ReportScenarioDetail,
  attemptCount: number,
  flaky: boolean,
  muted: boolean,
): ReportScenarioSummary {
  const {
    description: _description,
    labels: _labels,
    links: _links,
    message: _message,
    trace: _trace,
    steps: _steps,
    fixtures: _fixtures,
    attachments: _attachments,
    attempts: _attempts,
    diagnostics: _diagnostics,
    ...summary
  } = detail;
  return { ...summary, attemptCount, flaky, muted };
}

async function parseFixtures(
  container: ParsedContainer,
  bundle: BundleSource,
  scenarioUuid: string,
  context: AssetContext,
): Promise<ReportFixture[]> {
  const fixtureGroups = new Map<string, { name: string; before?: unknown; after?: unknown; occurrence: number }>();
  const occurrenceByName = new Map<string, number>();
  const add = (value: unknown, phase: 'before' | 'after', index: number) => {
    const item = asObject(value);
    const name = cleanText(item.name, 1_000) || `${phase} fixture ${index + 1}`;
    const normalized = name.toLocaleLowerCase('en-US');
    const occurrence = occurrenceByName.get(`${phase}:${normalized}`) ?? 0;
    occurrenceByName.set(`${phase}:${normalized}`, occurrence + 1);
    const key = `${normalized}\u0000${occurrence}`;
    const existing = fixtureGroups.get(key) ?? { name, occurrence };
    if (phase === 'before') existing.before = value;
    else existing.after = value;
    fixtureGroups.set(key, existing);
  };
  container.befores.forEach((value, index) => add(value, 'before', index));
  container.afters.forEach((value, index) => add(value, 'after', index));

  const output: ReportFixture[] = [];
  for (const [key, fixture] of fixtureGroups) {
    const before = fixture.before === undefined ? [] : [await parseFixtureStep(
      fixture.before,
      bundle,
      container,
      scenarioUuid,
      `before:${key}`,
      context,
    )];
    const after = fixture.after === undefined ? [] : [await parseFixtureStep(
      fixture.after,
      bundle,
      container,
      scenarioUuid,
      `after:${key}`,
      context,
    )];
    output.push({
      id: stableId('fixture', bundle.id, container.sourcePath, container.uuid ?? '', scenarioUuid, key),
      name: fixture.name,
      before,
      after,
    });
  }
  return output;
}

async function parseFixtureStep(
  value: unknown,
  bundle: BundleSource,
  container: ParsedContainer,
  scenarioUuid: string,
  phase: string,
  context: AssetContext,
): Promise<ReportStep> {
  const item = asObject(value);
  const stepCounter = { count: 0, warned: false, depthWarned: false };
  const start = finiteInteger(item.start);
  const stop = finiteInteger(item.stop);
  return {
    id: stableId('fixture-step', bundle.id, container.sourcePath, container.uuid ?? '', scenarioUuid, phase),
    name: cleanText(item.name, 2_000) || phase.split(':')[0],
    status: normalizeOutcome(item.status),
    start,
    stop,
    durationMs: duration(start, stop),
    ...optionalStatusDetails(item.statusDetails),
    parameters: normalizeParameters(item.parameters),
    attachments: await parseAttachments(item.attachments, bundle, container.sourcePath, phase, context),
    steps: await parseStepList(
      item.steps,
      bundle,
      container.sourcePath,
      scenarioUuid,
      phase,
      [],
      stepCounter,
      context,
    ),
  };
}

async function parseStepList(
  values: unknown,
  bundle: BundleSource,
  ownerPath: string,
  ownerUuid: string | null,
  scope: string,
  parentIndexes: number[],
  counter: { count: number; warned: boolean; depthWarned: boolean },
  context: AssetContext,
  depth = 0,
): Promise<ReportStep[]> {
  if (!Array.isArray(values)) return [];
  if (depth > MAX_TREE_DEPTH) {
    if (!counter.depthWarned) {
      context.diagnostics.push(`Nested Allure steps in "${ownerPath}" exceeded the depth limit; remaining children were omitted.`);
      counter.depthWarned = true;
    }
    return [];
  }
  const output: ReportStep[] = [];
  for (let index = 0; index < values.length; index += 1) {
    if (counter.count >= MAX_TREE_NODES) {
      if (!counter.warned) {
        context.diagnostics.push(`Allure steps in "${ownerPath}" exceeded the node limit; remaining steps were omitted.`);
        counter.warned = true;
      }
      break;
    }
    const item = asObject(values[index]);
    if (!Object.keys(item).length) continue;
    counter.count += 1;
    const indexes = [...parentIndexes, index];
    const stepPath = `${scope}:${indexes.join('.')}`;
    const start = finiteInteger(item.start);
    const stop = finiteInteger(item.stop);
    output.push({
      id: stableId('step', bundle.id, ownerPath, ownerUuid ?? '', stepPath),
      name: cleanText(item.name, 2_000) || `Step ${index + 1}`,
      status: normalizeOutcome(item.status),
      start,
      stop,
      durationMs: duration(start, stop),
      ...optionalStatusDetails(item.statusDetails),
      parameters: normalizeParameters(item.parameters),
      attachments: await parseAttachments(item.attachments, bundle, ownerPath, stepPath, context),
      steps: await parseStepList(
        item.steps,
        bundle,
        ownerPath,
        ownerUuid,
        scope,
        indexes,
        counter,
        context,
        depth + 1,
      ),
    });
  }
  return output;
}

async function parseAttachments(
  values: unknown,
  bundle: BundleSource,
  ownerPath: string,
  ownerIdentity: string,
  context: AssetContext,
): Promise<ReportAttachment[]> {
  if (!Array.isArray(values)) return [];
  const output: ReportAttachment[] = [];
  for (const value of values.slice(0, MAX_TREE_NODES)) {
    const item = asObject(value);
    const rawSource = typeof item.source === 'string' ? item.source.trim() : '';
    if (!rawSource) continue;
    const source = rawSource.slice(0, 2_048);
    const name = cleanText(item.name, 1_000) || rawSource.slice(0, 1_000);
    const resolvedPath = rawSource.length > 2_048 ? null : resolveAttachmentPath(bundle.resultsDir, source);
    if (!resolvedPath) {
      context.diagnostics.push(`Unsafe Allure attachment reference in "${ownerPath}" was omitted.`);
      output.push({
        id: stableId('asset', bundle.id, source),
        name,
        mimeType: 'application/octet-stream',
        size: null,
        available: false,
      });
      continue;
    }
    const entry = context.entriesByPath.get(resolvedPath);
    const id = stableId('asset', bundle.id, resolvedPath);
    if (!entry || entry.directory) {
      context.diagnostics.push(`Allure attachment "${source}" referenced by "${ownerPath}" is missing from bundle "${bundle.id}".`);
      output.push({ id, name, mimeType: 'application/octet-stream', size: null, available: false });
      continue;
    }
    let asset = context.assetsById.get(id);
    if (!asset) {
      if (entry.uncompressedSize > MAX_ASSET_BYTES) {
        context.diagnostics.push(`Allure attachment "${source}" exceeds the asset size limit and was omitted.`);
        output.push({ id, name, mimeType: 'application/octet-stream', size: null, available: false });
        continue;
      }
      try {
        const fileBuffer = await readEntryBounded(context.zipFiles[entry.path], MAX_ASSET_BYTES, context.extracted);
        asset = { id, sourcePath: entry.path, mimeType: sniffMimeType(fileBuffer, item.type), buffer: fileBuffer };
        context.assetsById.set(id, asset);
      } catch {
        context.diagnostics.push(`Allure attachment "${source}" could not be extracted within the report limits.`);
        output.push({ id, name, mimeType: 'application/octet-stream', size: null, available: false });
        continue;
      }
    }
    output.push({ id, name, mimeType: asset.mimeType, size: asset.buffer.length, available: true });
  }
  if (values.length > MAX_TREE_NODES) context.diagnostics.push(`Allure attachments in "${ownerIdentity}" exceeded the per-owner reference limit.`);
  return output;
}

function resolveAttachmentPath(resultsDir: string, source: string): string | null {
  try {
    const safeSource = validateArchivePath(source, false);
    return resultsDir ? `${resultsDir}/${safeSource}` : safeSource;
  } catch {
    return null;
  }
}

function sniffMimeType(buffer: Buffer, declaredType: unknown): string {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'))) return 'image/gif';
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buffer.includes(0)) return 'application/octet-stream';
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    if (String(declaredType).toLocaleLowerCase('en-US') === 'application/json') {
      JSON.parse(text);
      return 'application/json';
    }
    if (String(declaredType).toLocaleLowerCase('en-US') === 'text/plain') return 'text/plain';
  } catch {
    return 'application/octet-stream';
  }
  return 'application/octet-stream';
}

async function readEntryBounded(
  file: JSZip.JSZipObject,
  maxEntryBytes: number,
  state: ExtractionState,
): Promise<Buffer> {
  if (!file || file.dir) throw new Error('ZIP entry is unavailable.');
  const currentTotal = state.totalBytes;
  const stream = file.nodeStream('nodebuffer') as unknown as Readable;
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let length = 0;
    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      stream.destroy();
      reject(error);
    };
    stream.on('data', (chunk: Buffer | Uint8Array | string) => {
      const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      length += value.length;
      state.totalBytes = currentTotal + length;
      if (length > maxEntryBytes || state.totalBytes > MAX_ACTUAL_EXTRACTION_BYTES) {
        fail(new Error('ZIP entry exceeded an extraction limit.'));
        return;
      }
      chunks.push(value);
    });
    stream.on('error', (error) => fail(error));
    stream.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, length));
    });
  });
}

function matchMapping(
  rawLabels: unknown,
  mappingItems: AllureMappingItem[],
): { mapping: 'matched' | 'unmatched' | 'ambiguous'; testCaseId: number | null; tcRefId: string | null } {
  const labels = normalizeLabels(rawLabels);
  const explicitRefs = new Set(labels.filter((label) => ['testsaurus.ref', 'tcrefid'].includes(label.name.toLocaleLowerCase('en-US')))
    .map((label) => normalizeRef(label.value)).filter((value): value is string => value !== null));
  const refs = explicitRefs.size
    ? [...explicitRefs]
    : [...new Set(labels.filter((label) => label.name === 'tag' && looksLikeTcRef(label.value))
      .map((label) => normalizeRef(label.value)).filter((value): value is string => value !== null))];
  if (!refs.length) return { mapping: 'unmatched', testCaseId: null, tcRefId: null };
  if (refs.length > 1) return { mapping: 'ambiguous', testCaseId: null, tcRefId: refs.sort()[0] };

  const requested = refs[0];
  const leafItems = uniqueLeafMappingItems(mappingItems);
  const matches = leafItems.filter((item) => normalizeRef(item.tcRefId) === requested);
  if (matches.length !== 1) {
    return { mapping: matches.length ? 'ambiguous' : 'unmatched', testCaseId: null, tcRefId: requested };
  }
  return { mapping: 'matched', testCaseId: matches[0].testCaseId, tcRefId: matches[0].tcRefId };
}

function uniqueLeafMappingItems(mappingItems: AllureMappingItem[]): AllureMappingItem[] {
  const childBases = new Set<string>();
  for (const item of mappingItems) {
    const ref = normalizeRef(item.tcRefId);
    const match = ref?.match(/^(.*)#\d+$/u);
    if (match) childBases.add(`${item.testCaseId}\u0000${match[1]}`);
  }
  return mappingItems.filter((item) => {
    if (!item || typeof item.tcRefId !== 'string') return false;
    const ref = normalizeRef(item.tcRefId);
    if (!ref || /#\d+$/u.test(ref)) return true;
    return !childBases.has(`${item.testCaseId}\u0000${ref}`);
  });
}

function normalizeRef(value: string | null | undefined): string | null {
  const normalized = value?.trim().replace(/^@/u, '').toLocaleUpperCase('en-US');
  return normalized || null;
}

function looksLikeTcRef(value: string): boolean {
  return /^(?:@)?[a-z][a-z0-9]*(?:-[a-z0-9]+)*-\d+(?:#\d+)?$/iu.test(value.trim());
}

function normalizeParameters(value: unknown): ReportParameter[] {
  if (!Array.isArray(value)) return [];
  const result: ReportParameter[] = [];
  for (const candidate of value.slice(0, MAX_TREE_NODES)) {
    const item = asObject(candidate);
    const name = cleanText(item.name, 1_000);
    if (!name) continue;
    const modeValue = typeof item.mode === 'string' ? item.mode.toLocaleLowerCase('en-US') : 'default';
    if (modeValue === 'hidden' || item.hidden === true) continue;
    const mode: ReportParameter['mode'] = ['masked', 'redacted'].includes(modeValue) || item.redacted === true
      ? 'masked'
      : 'default';
    const rawValue = primitiveText(item.value);
    result.push({
      name,
      value: mode === 'masked' ? '[REDACTED]' : rawValue,
      mode,
      ...(typeof item.excluded === 'boolean' ? { excluded: item.excluded } : {}),
    });
  }
  return result;
}

function parameterIdentity(value: unknown): string {
  if (!Array.isArray(value)) return stableId('params', 'missing');
  if (value.length > MAX_TREE_NODES) return '';
  const params = value.map((candidate) => {
    const item = asObject(candidate);
    return {
      name: cleanText(item.name, 1_000),
      value: primitiveText(item.value),
      excluded: item.excluded === true,
    };
  }).filter((item) => item.name && !item.excluded).sort((a, b) =>
    a.name.localeCompare(b.name) || a.value.localeCompare(b.value));
  return stableId('params', JSON.stringify(params));
}

function normalizeLabels(value: unknown): ReportLabel[] {
  if (!Array.isArray(value)) return [];
  const labels: ReportLabel[] = [];
  for (const candidate of value.slice(0, MAX_TREE_NODES)) {
    const item = asObject(candidate);
    const name = cleanText(item.name, 200);
    const labelValue = primitiveText(item.value);
    if (!name || labelValue === '') continue;
    labels.push({ name, value: labelValue });
  }
  return labels;
}

function suitePath(labels: ReportLabel[]): string[] {
  const ordered = ['parentSuite', 'suite', 'subSuite'];
  const suite = ordered.flatMap((name) => labels.filter((label) => label.name === name).map((label) => label.value));
  // pytest-bdd emits feature grouping without explicit suite labels.
  return suite.length ? suite : labels.filter((label) => label.name === 'feature').map((label) => label.value);
}

function normalizeLinks(value: unknown): Array<{ name: string; url: string; type?: string }> {
  if (!Array.isArray(value)) return [];
  const links: Array<{ name: string; url: string; type?: string }> = [];
  for (const candidate of value.slice(0, 100)) {
    const item = asObject(candidate);
    const url = cleanText(item.url, 2_048);
    if (!url) continue;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol) || parsed.username || parsed.password) continue;
    links.push({
      name: cleanText(item.name, 1_000) || url,
      url: parsed.toString(),
      ...(typeof item.type === 'string' ? { type: cleanText(item.type, 100) } : {}),
    });
  }
  return links;
}

function safeDescription(description: unknown, descriptionHtml: unknown): string | null {
  let value = typeof description === 'string' ? description : typeof descriptionHtml === 'string' ? descriptionHtml : '';
  if (!value) return null;
  value = value.replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/giu, ' ')
    .replace(/<\s*br\s*\/?>/giu, '\n')
    .replace(/<\s*\/\s*(p|div|li|h[1-6])\s*>/giu, '\n')
    .replace(/<[^>]*>/gu, ' ')
    .replace(/&nbsp;/giu, ' ')
    .replace(/&amp;/giu, '&')
    .replace(/&quot;/giu, '"')
    .replace(/&#39;|&apos;/giu, "'")
    .replace(/\r\n?/gu, '\n')
    .replace(/[ \t]{2,}/gu, ' ')
    .replace(/[ \t]+\n/gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
  return value ? value.slice(0, MAX_PUBLIC_TEXT) : null;
}

function normalizeOutcome(value: unknown): AllureOutcome {
  switch (typeof value === 'string' ? value.toLocaleLowerCase('en-US') : '') {
    case 'passed': return 'passed';
    case 'failed': return 'failed';
    case 'broken': return 'broken';
    case 'skipped': return 'skipped';
    case 'unknown': return 'unknown';
    default: return 'unknown';
  }
}

function timing(startValue: unknown, stopValue: unknown): Pick<ReportScenarioSummary, 'start' | 'stop' | 'durationMs'> {
  const start = finiteInteger(startValue);
  const stop = finiteInteger(stopValue);
  return { start, stop, durationMs: duration(start, stop) };
}

function duration(start: number | null, stop: number | null): number | null {
  return start != null && stop != null && stop >= start ? stop - start : null;
}

function optionalStatusDetails(value: unknown): Pick<ReportStep, 'message' | 'trace'> {
  const details = asObject(value);
  const message = cleanText(details.message, MAX_PUBLIC_TEXT);
  const trace = cleanText(details.trace, MAX_PUBLIC_TEXT);
  return {
    ...(message ? { message } : {}),
    ...(trace ? { trace } : {}),
  };
}

function finiteInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

function boundedId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 512 ? trimmed : null;
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength).trim() : '';
}

function primitiveText(value: unknown): string {
  if (typeof value === 'string') return value.slice(0, MAX_PUBLIC_TEXT);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return String(value);
  return '';
}

function asObject(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.slice(0, MAX_TREE_NODES).filter((item): item is string => typeof item === 'string' && item.length <= 512)
    : [];
}

function boundedArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value.slice(0, MAX_TREE_NODES) : [];
}

function boolValue(value: unknown): boolean {
  return value === true || (typeof value === 'string' && value.toLocaleLowerCase('en-US') === 'true');
}

function labelFlag(labels: ReportLabel[], name: string): boolean {
  return labels.some((label) => label.name.toLocaleLowerCase('en-US') === name && boolValue(label.value));
}

function preserveFlagLabel(labels: ReportLabel[], name: string, value: unknown): void {
  const flagValue = typeof value === 'boolean' ? value :
    typeof value === 'string' && ['true', 'false'].includes(value.toLocaleLowerCase('en-US'))
      ? value.toLocaleLowerCase('en-US') === 'true' : null;
  if (flagValue == null) return;
  if (!labels.some((label) => label.name.toLocaleLowerCase('en-US') === name && label.value === String(flagValue))) {
    labels.push({ name, value: String(flagValue) });
  }
}

function stableId(...parts: string[]): string {
  return `allure-${createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32)}`;
}

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function uniqueDiagnostics(diagnostics: string[]): string[] {
  return [...new Set(diagnostics)].slice(0, MAX_DIAGNOSTICS)
    .map((diagnostic) => diagnostic.replace(/[\u0000-\u001f\u007f<>]/gu, '_').slice(0, 1_000));
}
