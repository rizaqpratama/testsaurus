import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { getTestCaseGherkinValidationMessage } from '../../../common/gherkin.utils';
import { TestCase } from '../../../test-cases/test-case.entity';
import { loadTestCase } from '../../domain/test-case-record';
import { TestCaseSearch } from '../../domain/test-case-search';
import { GherkinIssuesQueryDto } from './gherkin-issues-query.dto';

export interface TestCaseGherkinIssue {
  testCaseId: number;
  refId: string | null;
  title: string;
  reason: string;
}
@Injectable()
export class ScanTestCaseGherkinIssuesUseCase {
  constructor(@InjectRepository(TestCase) private readonly repo: Repository<TestCase>, private readonly search: TestCaseSearch) {}

  private gherkinIssueMatchesQuery(issue: TestCaseGherkinIssue, q: string): boolean {
    const haystack = [issue.refId, issue.title, issue.reason, String(issue.testCaseId)]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }

  private async collectGherkinIssueForCase(projectId: number, testCaseId: number): Promise<TestCaseGherkinIssue[]> {
    try {
      const testCase = await loadTestCase(this.repo, testCaseId);
      if (testCase.projectId !== projectId || testCase.isEmbedded) return [];
      const reason = getTestCaseGherkinValidationMessage(testCase.content ?? '');
      if (!reason) return [];
      return [{
        testCaseId: testCase.id,
        refId: testCase.refId ?? null,
        title: testCase.title,
        reason,
      }];
    } catch {
      return [];
    }
  }

  private inferGherkinFocusCaseId(query: GherkinIssuesQueryDto): number | undefined {
    if (query.testCaseId) return query.testCaseId;
    const hasStructuralFilters =
      (query.status?.length ?? 0) > 0
      || (query.priority?.length ?? 0) > 0
      || (query.automationTestCoverage?.length ?? 0) > 0
      || (query.tags?.length ?? 0) > 0
      || (query.metadata?.length ?? 0) > 0;
    if (hasStructuralFilters) return undefined;
    const trimmed = (query.q ?? '').trim();
    if (/^\d+$/.test(trimmed)) return Number(trimmed);
    return undefined;
  }

  async execute(input: { projectId: number; query?: GherkinIssuesQueryDto }): Promise<{ data: TestCaseGherkinIssue[]; meta: { page: number; limit: number; total: number; pages: number } }> {
    const { projectId, query = new GherkinIssuesQueryDto() } = input;
    const page = query.page && query.page >= 1 ? query.page : 1;
    const limit = query.limit && query.limit >= 1 && query.limit <= 200 ? query.limit : 100;
    const q = (query.q ?? '').trim().toLowerCase();
    const focusCaseId = this.inferGherkinFocusCaseId(query);

    if (focusCaseId) {
      let issues = await this.collectGherkinIssueForCase(projectId, focusCaseId);
      if (q && String(focusCaseId) !== (query.q ?? '').trim()) {
        issues = issues.filter((issue) => this.gherkinIssueMatchesQuery(issue, q));
      }
      const total = issues.length;
      const pages = total === 0 ? 0 : Math.ceil(total / limit);
      const safePage = pages === 0 ? 1 : Math.min(page, pages);
      const start = (safePage - 1) * limit;
      return {
        data: issues.slice(start, start + limit),
        meta: { page: safePage, limit, total, pages },
      };
    }

    const { data: cases } = await this.search.search(
      {
        projectId,
        q: query.q,
        status: query.status,
        priority: query.priority,
        automationTestCoverage: query.automationTestCoverage,
        tags: query.tags,
        metadata: query.metadata,
        isEmbedded: false,
        page: 1,
        limit: 100_000,
      },
      null,
    );

    let issues: TestCaseGherkinIssue[] = [];
    for (const testCase of cases) {
      const reason = getTestCaseGherkinValidationMessage(testCase.content ?? '');
      if (reason) {
        issues.push({
          testCaseId: testCase.id,
          refId: testCase.refId ?? null,
          title: testCase.title,
          reason,
        });
      }
    }

    if (q) {
      issues = issues.filter((issue) => this.gherkinIssueMatchesQuery(issue, q));
    }

    const total = issues.length;
    const pages = total === 0 ? 0 : Math.ceil(total / limit);
    const safePage = pages === 0 ? 1 : Math.min(page, pages);
    const start = (safePage - 1) * limit;
    const data = issues.slice(start, start + limit);

    return { data, meta: { page: safePage, limit, total, pages } };
  }
}
