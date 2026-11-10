import { BadRequestException, Injectable } from '@nestjs/common';
import { buildStepEvidenceKey, normalizeStepEvidenceName } from '@testsaurus/shared';
import { XMLParser } from 'fast-xml-parser';
import { expandScenarioOutline, extractRawContent, parseStepsWithTables } from '../../test-management/public/gherkin';
import { tryNormalizeTcRefId } from './test-run-ingest-match';
import { TestRunItem } from './test-run-item.entity';
import { parseTcRefId } from './test-run-reference';
import { TestRun } from './test-run.entity';
import {
  NormalizedIngestResult,
  AllureStepEvidence,
  AllureAttachmentTask,
  ParsedReportsZip,
  allureStepStatus,
  ArtifactCapableIngestDto,
  ZipFileEntry,
} from './test-run-support';
import * as JSZip from 'jszip';

@Injectable()
export class IngestResultParsers {
  private asArray<T>(value: T | T[] | undefined | null): T[] {
    if (value == null) return [];
    return Array.isArray(value) ? value : [value];
  }

  private extractXmlNodeText(value: unknown): string {
    if (value == null) return '';
    if (typeof value === 'string') return value.trim();
    if (Array.isArray(value)) {
      return value.map((entry) => this.extractXmlNodeText(entry)).filter(Boolean).join('\n').trim();
    }
    if (typeof value === 'object') {
      const candidate = value as Record<string, unknown>;
      const message = typeof candidate.message === 'string' ? candidate.message.trim() : '';
      const text = this.extractXmlNodeText(candidate['#text']);
      return [message, text].filter(Boolean).join('\n').trim();
    }
    return String(value).trim();
  }

  private parseJunitDurationMs(value: unknown): number | undefined {
    if (value == null) return undefined;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return undefined;
    return Math.round(parsed * 1000);
  }

  private normalizePytestName(name: string): string {
    if (!name.startsWith('test_') || !name.includes('__')) return name;
    const parts = name.slice('test_'.length).split('__');
    return parts
      .map((part) => { const s = part.replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); })
      .join(' - ');
  }

  private parseOptionalInt(value: unknown): number | undefined {
    if (typeof value === 'number' && Number.isInteger(value)) return value;
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim());
    return undefined;
  }

  private readNamedXmlValue(node: Record<string, unknown>, name: string): string | undefined {
    const direct = node[name];
    if (typeof direct === 'string' && direct.trim()) return direct.trim();

    const properties = node.properties as Record<string, unknown> | undefined;
    for (const prop of this.asArray(properties?.property as Record<string, unknown> | Record<string, unknown>[] | undefined)) {
      if (prop?.name === name && typeof prop.value === 'string' && prop.value.trim()) {
        return prop.value.trim();
      }
    }
    return undefined;
  }

  private parseJunitXml(buffer: Buffer): NormalizedIngestResult[] {
    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '',
      textNodeName: '#text',
      trimValues: true,
      parseTagValue: false,
    });
    let parsed: Record<string, unknown>;
    try {
      parsed = parser.parse(buffer.toString('utf8')) as Record<string, unknown>;
    } catch {
      throw new BadRequestException('Invalid JUnit XML file');
    }

    const suiteRoots = [
      ...this.asArray((parsed.testsuites as Record<string, unknown> | undefined)?.testsuite as Record<string, unknown> | Record<string, unknown>[] | undefined),
      ...this.asArray(parsed.testsuite as Record<string, unknown> | Record<string, unknown>[] | undefined),
    ];
    const withIdentityRows: NormalizedIngestResult[] = [];
    const titleOnlyAggregated = new Map<string, NormalizedIngestResult>();

    for (const suite of suiteRoots) {
      for (const testcase of this.asArray((suite as Record<string, unknown>).testcase as Record<string, unknown> | Record<string, unknown>[] | undefined)) {
        const node = testcase as Record<string, unknown>;
        const title = typeof node.name === 'string' ? this.normalizePytestName(node.name.trim()) : '';
        const tcRefId = this.readNamedXmlValue(node, 'tcRefId');
        if (!title && !tcRefId) continue;

        let status: NormalizedIngestResult['status'] = 'passed';
        let errorLog: string | undefined;
        let errorStack: string | undefined;

        if (node.error !== undefined) {
          status = 'error';
          const text = this.extractXmlNodeText(node.error);
          errorLog = text || undefined;
          errorStack = text || undefined;
        } else if (node.failure !== undefined) {
          status = 'failed';
          const text = this.extractXmlNodeText(node.failure);
          errorLog = text || undefined;
          errorStack = text || undefined;
        } else if (node.skipped !== undefined) {
          status = 'skipped';
        }

        const next: NormalizedIngestResult = {
          tcRefId,
          testCaseId: this.parseOptionalInt(this.readNamedXmlValue(node, 'testCaseId') ?? node.testCaseId),
          title: title || undefined,
          status,
          durationMs: this.parseJunitDurationMs(node.time),
          errorLog,
          errorStack,
        };

        if (tryNormalizeTcRefId(tcRefId)) {
          withIdentityRows.push(next);
          continue;
        }

        if (!title) {
          withIdentityRows.push(next);
          continue;
        }

        const aggregateKey = `title:${title.toLowerCase()}`;
        const existing = titleOnlyAggregated.get(aggregateKey);
        if (!existing) {
          titleOnlyAggregated.set(aggregateKey, next);
          continue;
        }

        const mergedStatus = this.pickWorseStatus(existing.status, next.status);
        titleOnlyAggregated.set(aggregateKey, {
          ...existing,
          ...next,
          tcRefId: existing.tcRefId ?? next.tcRefId,
          testCaseId: existing.testCaseId ?? next.testCaseId,
          status: mergedStatus,
          durationMs: next.durationMs ?? existing.durationMs,
          errorLog: next.errorLog ?? existing.errorLog,
          errorStack: next.errorStack ?? existing.errorStack,
        });
      }
    }

    const results = [...withIdentityRows, ...titleOnlyAggregated.values()];
    if (!results.length) {
      throw new BadRequestException('JUnit XML file contains no test cases');
    }
    return results;
  }

  private extractAllureIdentity(data: Record<string, unknown>): { tcRefId?: string; testCaseId?: number } {
    let tcRefId: string | undefined;
    let testCaseId: number | undefined;
    const taggedRefs = new Set<string>();
    for (const entry of [
      ...this.asArray(data.labels as unknown),
      ...this.asArray(data.parameters as unknown),
    ]) {
      const item = entry as Record<string, unknown>;
      if (['tcRefId', 'testsaurus.ref'].includes(String(item?.name)) && typeof item.value === 'string' && item.value.trim()) {
        tcRefId = item.value.trim();
      }
      if (
        item?.name === 'tag' &&
        typeof item.value === 'string' &&
        /^(?:@)?[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d+(?:#\d+)?$/i.test(item.value.trim()) &&
        tryNormalizeTcRefId(item.value)
      ) {
        taggedRefs.add(item.value.trim());
      }
      if (item?.name === 'testCaseId') {
        testCaseId = this.parseOptionalInt(item.value) ?? testCaseId;
      }
    }
    if (!tcRefId && taggedRefs.size === 1) tcRefId = [...taggedRefs][0];
    return { tcRefId, testCaseId };
  }

  private parseAllureResults(jsonBuffers: Buffer[]): { results: NormalizedIngestResult[]; tasks: AllureAttachmentTask[] } {
    const tasks: AllureAttachmentTask[] = [];
    const results: NormalizedIngestResult[] = [];
    for (const buf of jsonBuffers) {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
      } catch {
        continue;
      }

      const itemTitle = typeof data.name === 'string' ? data.name.trim() : '';
      if (!itemTitle) continue;
      const identity = this.extractAllureIdentity(data);
      const outlineParameters = this.asArray(data.parameters as unknown)
        .map((value) => value as Record<string, unknown>)
        .filter((value) => !['nv_context', 'tcRefId', 'testsaurus.ref', 'testCaseId'].includes(String(value?.name)) && typeof value?.value === 'string')
        .map((value) => (value.value as string).trim())
        .filter((value) => value.length > 0 && value.length <= 200);
      const outlineParameterValues = Object.fromEntries(this.asArray(data.parameters as unknown)
        .map((value) => value as Record<string, unknown>)
        .filter((value) => typeof value?.name === 'string' && typeof value.value === 'string'
          && !['nv_context', 'tcRefId', 'testsaurus.ref', 'testCaseId'].includes(value.name))
        .map((value) => [value.name as string, value.value as string]));
      const outcome = typeof data.status === 'string' ? data.status : 'unknown';
      const result: NormalizedIngestResult = {
        ...identity,
        title: itemTitle,
        outlineParameters,
        outlineParameterValues,
        status: allureStepStatus(outcome) ?? 'other',
        durationMs: typeof data.start === 'number' && typeof data.stop === 'number' &&
          Number.isFinite(data.start) && Number.isFinite(data.stop) && data.stop >= data.start
          ? Math.round(data.stop - data.start) : undefined,
        errorLog: typeof data.statusDetails === 'object' && data.statusDetails && typeof (data.statusDetails as any).message === 'string'
          ? (data.statusDetails as any).message : undefined,
        errorStack: typeof data.statusDetails === 'object' && data.statusDetails && typeof (data.statusDetails as any).trace === 'string'
          ? (data.statusDetails as any).trace : undefined,
        allureSteps: [],
      };
      const occurrences = new Map<string, number>();
      const resultTaskOffset = tasks.length;

      const visit = (stepValue: unknown, parentPath: string[] = []) => {
        for (const stepValueEntry of this.asArray(stepValue)) {
          const step = stepValueEntry as Record<string, unknown>;
          if (!step || typeof step.name !== 'string' || !step.name.trim()) continue;
          const name = step.name.trim();
          const normalizedName = normalizeStepEvidenceName(name);
          const stepOccurrence = occurrences.get(normalizedName) ?? 0;
          occurrences.set(normalizedName, stepOccurrence + 1);
          const path = [...parentPath, name];
          const stepStatus = typeof step.status === 'string' ? step.status : 'unknown';
          const statusDetails = step.statusDetails as Record<string, unknown> | undefined;
          result.allureSteps!.push({
            name,
            status: stepStatus,
            message: typeof statusDetails?.message === 'string' ? statusDetails.message : undefined,
            trace: typeof statusDetails?.trace === 'string' ? statusDetails.trace : undefined,
            path,
          });
          for (const att of this.asArray(step.attachments as unknown)) {
            const a = att as Record<string, unknown>;
            if (typeof a.source === 'string' && typeof a.type === 'string') {
              tasks.push({ ...identity, itemTitle, outlineParameters, outlineParameterValues, stepPath: path, stepOccurrence, source: a.source, displayName: String(a.name ?? a.source), mimeType: a.type });
            }
          }
          visit(step.steps, path);
        }
      };
      visit(data.steps);
      const stepCounts = new Map<string, number>();
      for (const step of result.allureSteps!) {
        const key = normalizeStepEvidenceName(step.name);
        stepCounts.set(key, (stepCounts.get(key) ?? 0) + 1);
      }
      for (const task of tasks.slice(resultTaskOffset)) {
        const stepName = task.stepPath?.[task.stepPath.length - 1];
        if (stepName) task.stepOccurrenceCount = stepCounts.get(normalizeStepEvidenceName(stepName));
      }
      results.push(result);

      for (const att of this.asArray(data.attachments as unknown)) {
        const a = att as Record<string, unknown>;
        if (typeof a.source === 'string' && typeof a.type === 'string')
          tasks.push({ ...identity, itemTitle, outlineParameters, outlineParameterValues, source: a.source, displayName: String(a.name ?? a.source), mimeType: a.type });
      }

    }
    return { results, tasks };
  }

  private isAllureSubReportXml(filename: string): boolean {
    return /(?:^|\/)allure[-_]results\//i.test(filename);
  }

  private pickWorseStatus(
    left: NormalizedIngestResult['status'],
    right: NormalizedIngestResult['status'],
  ): NormalizedIngestResult['status'] {
    const severity: Record<NormalizedIngestResult['status'], number> = {
      passed: 0,
      other: 1,
      skipped: 2,
      failed: 3,
      error: 4,
    };
    return severity[right] > severity[left] ? right : left;
  }

  private mergeAllureStepEvidence(
    junitResults: NormalizedIngestResult[],
    allureResults: NormalizedIngestResult[],
  ): NormalizedIngestResult[] {
    const outlineTargets = new Map<NormalizedIngestResult, NormalizedIngestResult>();
    for (const allure of allureResults) {
      const target = this.resolveOutlineChildByParameters(allure.tcRefId, allure.outlineParameters, junitResults);
      if (target) outlineTargets.set(allure, target);
    }
    const identityMatches = (left: NormalizedIngestResult, right: NormalizedIngestResult) => {
      const leftRef = tryNormalizeTcRefId(left.tcRefId);
      const rightRef = tryNormalizeTcRefId(right.tcRefId);
      if (leftRef && rightRef) return leftRef === rightRef || outlineTargets.get(right) === left;
      if (left.testCaseId && right.testCaseId) return left.testCaseId === right.testCaseId;
      return !!left.title && !!right.title && normalizeStepEvidenceName(left.title) === normalizeStepEvidenceName(right.title);
    };
    const standaloneRef = (result: NormalizedIngestResult): string | null => {
      const ref = tryNormalizeTcRefId(result.tcRefId);
      // A parent tag plus parameters cannot identify an outline row on its own.
      if (ref && (result.outlineParameters?.length || Object.keys(result.outlineParameterValues ?? {}).length) &&
        parseTcRefId(ref).outlineIdx == null) return null;
      return ref;
    };
    const merged = junitResults.map((result) => {
      const matches = allureResults.filter((allure) => identityMatches(result, allure));
      if (matches.length !== 1) return result;
      const ref = tryNormalizeTcRefId(result.tcRefId) ?? standaloneRef(matches[0]);
      return {
        ...result,
        ...(ref && !tryNormalizeTcRefId(result.tcRefId) ? { tcRefId: ref } : {}),
        errorLog: result.errorLog ?? matches[0].errorLog,
        errorStack: result.errorStack ?? matches[0].errorStack,
        allureSteps: matches[0].allureSteps ?? [],
      };
    });
    const reportedRefs = new Set(merged.map((result) => tryNormalizeTcRefId(result.tcRefId)).filter(Boolean));
    // Pytest JUnit may omit refs and use function names unrelated to saved titles.
    // Allure's explicit refs/reference tags can report these outcomes directly.
    const missingRefResults = allureResults.filter((result) => {
      const ref = standaloneRef(result);
      return ref != null && !reportedRefs.has(ref) && !outlineTargets.has(result);
    });
    return [...merged, ...missingRefResults];
  }

  mapAllureStepEvidence(
    item: TestRunItem,
    evidence: AllureStepEvidence[],
    embeddedMap: Map<string, string[]> = new Map(),
  ): {
    statuses: Array<{ index: number; status: string; stepKey: string; stepName: string; stepIdentityCount: number; message?: string; trace?: string; allureStatus: string }>;
    unmatched: AllureStepEvidence[];
  } {
    const candidates = this.getSnapshotStepCandidates(item, embeddedMap);
    const reportCounts = new Map<string, number>();
    for (const step of evidence) {
      const key = normalizeStepEvidenceName(step.name);
      reportCounts.set(key, (reportCounts.get(key) ?? 0) + 1);
    }
    const candidateByName = new Map<string, Array<{ index: number; text: string }>>();
    for (const candidate of candidates) {
      const key = normalizeStepEvidenceName(candidate.text);
      candidateByName.set(key, [...(candidateByName.get(key) ?? []), candidate]);
    }
    const occurrences = new Map<string, number>();
    const statuses: Array<{ index: number; status: string; stepKey: string; stepName: string; stepIdentityCount: number; message?: string; trace?: string; allureStatus: string }> = [];
    const unmatched: AllureStepEvidence[] = [];
    for (const step of evidence) {
      const key = normalizeStepEvidenceName(step.name);
      const occurrence = occurrences.get(key) ?? 0;
      occurrences.set(key, occurrence + 1);
      const matches = candidateByName.get(key) ?? [];
      // Text is the identity evidence. Duplicate names are only assigned by
      // occurrence when the report and frozen snapshot contain the same count.
      const index = matches.length === 1 && reportCounts.get(key) === 1
        ? matches[0].index
        : matches.length > 1 && matches.length === reportCounts.get(key)
          ? matches[occurrence]?.index
          : undefined;
      const status = allureStepStatus(step.status);
      if (index === undefined || !status) {
        unmatched.push(step);
        continue;
      }
      statuses.push({
        index,
        status,
        stepKey: buildStepEvidenceKey(step.name, occurrence),
        stepName: step.name,
        stepIdentityCount: reportCounts.get(key) ?? 1,
        message: step.message,
        trace: step.trace,
        allureStatus: step.status,
      });
    }
    return { statuses, unmatched };
  }

  getSnapshotStepCandidates(
    item: TestRunItem,
    embeddedMap: Map<string, string[]> = new Map(),
  ): Array<{ index: number; text: string }> {
    const backgroundSteps = item.snapshotBackground
      ? parseStepsWithTables(item.snapshotBackground)
      : [];
    const expandEmbedded = (steps: Array<{ text: string }>, seen = new Set<string>(), depth = 10): Array<{ text: string }> => {
      if (depth <= 0) return steps;
      const expanded: Array<{ text: string }> = [];
      for (const step of steps) {
        const call = step.text.match(/^\s*(?:Given|When|Then|And|But)\s+call\s*\(\s*"([^"]+)"\s*\)/i);
        const calledName = call?.[1];
        const key = calledName?.toLocaleLowerCase();
        const embedded = key ? embeddedMap.get(key) : undefined;
        if (!calledName || !embedded || seen.has(key!)) {
          expanded.push(step);
          continue;
        }
        const nextSeen = new Set(seen);
        nextSeen.add(key!);
        expanded.push(...expandEmbedded(embedded.map((text) => ({ text })), nextSeen, depth - 1));
      }
      return expanded;
    };
    const frozenScenarioSteps = item.snapshotStepsList?.length
      ? item.snapshotStepsList
      : parseStepsWithTables(extractRawContent(item.snapshotSteps));
    const scenarioSteps = expandEmbedded(frozenScenarioSteps);
    return [
      ...backgroundSteps.map((step, index) => ({ index, text: step.text })),
      ...scenarioSteps.map((step, index) => ({ index: backgroundSteps.length + index, text: step.text })),
    ];
  }

  resolveOutlineChildFromSnapshot(
    parentRefId: string | undefined,
    values: Record<string, string> | undefined,
    items: TestRunItem[],
  ): TestRunItem | null {
    const ref = tryNormalizeTcRefId(parentRefId);
    if (!ref || parseTcRefId(ref).outlineIdx != null || !values || !Object.keys(values).length) return null;
    const children = items.filter((item) => item.parentOutlineId != null && item.tcRefId &&
      parseTcRefId(item.tcRefId).refId === ref);
    const parentIds = new Set(children.map((item) => item.parentOutlineId));
    const matches: Array<{ parentId: number; outlineIdx: number }> = [];
    for (const parent of items.filter((item) => parentIds.has(item.id))) {
      const expanded = expandScenarioOutline(extractRawContent(parent.snapshotSteps));
      for (const row of expanded?.rows ?? []) {
        const expected = Object.entries(row.exampleValues);
        if (expected.length && expected.every(([key, value]) => values[key] === value)) {
          matches.push({ parentId: parent.id, outlineIdx: row.outlineIdx });
        }
      }
    }
    // Check the entire frozen table before filtering to selected rows: duplicate
    // values must not redirect an unselected row's result to its selected sibling.
    if (matches.length !== 1) return null;
    const selected = children.filter((item) => item.parentOutlineId === matches[0].parentId &&
      item.outlineIdx === matches[0].outlineIdx);
    return selected.length === 1 ? selected[0] : null;
  }

  resolveOutlineChildByParameters<T extends { tcRefId?: string; title?: string; snapshotTitle?: string | null; testCase?: { title?: string | null } | null }>(
    parentRefId: string | undefined,
    parameters: string[] | undefined,
    candidates: T[],
  ): T | null {
    const normalizedParentRef = tryNormalizeTcRefId(parentRefId);
    if (!normalizedParentRef || /#\d+$/.test(normalizedParentRef) || !parameters?.length) return null;
    const expectedRowId = normalizeStepEvidenceName(parameters.join('-'));
    const matches = candidates.filter((candidate) => {
      const childRef = tryNormalizeTcRefId(candidate.tcRefId);
      const candidateTitle = candidate.title ?? candidate.snapshotTitle ?? candidate.testCase?.title ?? '';
      if (!childRef || childRef.replace(/#\d+$/, '') !== normalizedParentRef || !/#\d+$/.test(childRef) || !candidateTitle) return false;
      const rowId = candidateTitle.match(/\[([^\[\]]*)\]\s*$/)?.[1];
      return rowId !== undefined && normalizeStepEvidenceName(rowId) === expectedRowId;
    });
    return matches.length === 1 ? matches[0] : null;
  }

  buildIngestArtifactStoredName(testRunId: number, itemId: number, idempotencyKey: string, source: string): string {
    return `test-runs/${testRunId}/ingests/${encodeURIComponent(idempotencyKey)}/${itemId}/${encodeURIComponent(source)}`;
  }

  buildIngestArtifactStoredNamePrefix(testRunId: number, idempotencyKey: string): string {
    return `test-runs/${testRunId}/ingests/${encodeURIComponent(idempotencyKey)}/`;
  }

  buildRawIngestArtifactKey(
    runId: number,
    executionId: number,
    githubRunAttempt: number,
    digest: string,
  ): string {
    return `test-runs/${runId}/executions/${executionId}/github-attempts/${githubRunAttempt}/${digest}/raw.zip`;
  }

  async parseReportsZip(buffer: Buffer): Promise<ParsedReportsZip> {
    // A corrupt upload is a client error, not a server fault.
    const zip = await JSZip.loadAsync(buffer).catch(() => {
      throw new BadRequestException('The reports archive is not a valid ZIP file');
    });
    const junitResults: NormalizedIngestResult[] = [];
    const allureBuffers: Buffer[] = [];
    const zipByBasename = new Map<string, ZipFileEntry>();
    for (const [filename, file] of Object.entries(zip.files)) {
      if (!file.dir) {
        zipByBasename.set(filename.split('/').pop()!, file);
      }
      if (file.dir) continue;
      if (filename.endsWith('.xml') && !this.isAllureSubReportXml(filename)) {
        try {
          junitResults.push(...this.parseJunitXml(await file.async('nodebuffer')));
        } catch {
          // Ignore non-JUnit XML files bundled next to the report.
        }
      } else if (filename.endsWith('-result.json')) {
        allureBuffers.push(await file.async('nodebuffer'));
      }
    }
    const parsedAllure = this.parseAllureResults(allureBuffers);
    const allureTasks = parsedAllure.tasks.map((task) => {
      const child = this.resolveOutlineChildByParameters(task.tcRefId, task.outlineParameters, junitResults);
      return child?.tcRefId ? { ...task, resolvedTcRefId: child.tcRefId } : task;
    });
    return {
      allureResults: parsedAllure.results,
      allureTasks,
      zipByBasename,
      junitResults: this.mergeAllureStepEvidence(junitResults, parsedAllure.results),
    };
  }

  isZipIngestFile(file: Express.Multer.File): boolean {
    const filename = file.originalname?.toLowerCase() ?? '';
    const mimetype = file.mimetype?.toLowerCase() ?? '';
    if (filename.endsWith('.zip') || mimetype.includes('zip')) return true;
    return file.buffer?.subarray(0, 2).toString() === 'PK';
  }

  private validateJunitIngestFile(file: Express.Multer.File, errorMessage: string): void {
    const filename = file.originalname?.toLowerCase() ?? '';
    const mimetype = file.mimetype?.toLowerCase() ?? '';
    const allowedMime = new Set(['application/xml', 'text/xml', 'text/plain', 'application/octet-stream']);
    if (!filename.endsWith('.xml') && !allowedMime.has(mimetype)) {
      throw new BadRequestException(errorMessage);
    }
  }

  async ingestJunitXmlFile<T extends ArtifactCapableIngestDto>(
    dto: T,
    file: Express.Multer.File,
    finalizeIngest: (dto: T, idempotencyKeyHeader?: string) => Promise<TestRun>,
    errorMessage: string,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    this.validateJunitIngestFile(file, errorMessage);
    const results = this.parseJunitXml(file.buffer);
    return finalizeIngest({
      ...dto,
      results,
    } as T, idempotencyKeyHeader);
  }
}
