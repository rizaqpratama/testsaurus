import { Body, Controller, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { SearchSemanticTestCasesUseCase } from './search-semantic-test-cases.use-case';

/**
 * These filters became multi-valued, but `search-semantic` takes a raw body with
 * no DTO, so nothing coerces a single value the way TestCaseQueryDto does for the
 * GET routes. A bare string reaching `= ANY($n::text[])` is a 500
 * ("malformed array literal"), so normalise here — existing callers such as
 * mcp-server still send `status: 'active'`.
 */
const toArray = (value?: string | string[]): string[] | undefined => {
  if (value === undefined || value === null) return undefined;
  return Array.isArray(value) ? value : [value];
};


@ApiTags('TestCases')
@Controller()
export class SearchSemanticTestCasesController {
  constructor(private readonly operation: SearchSemanticTestCasesUseCase) {}

  @Post('projects/:projectId/test-cases/search-semantic')
  @ApiOperation({ operationId: 'TestCasesController_searchSemantic', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES)
  searchSemantic(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body()
    body: {
      query?: string;
      q?: string;             // backwards-compat alias
      limit?: number;
      tags?: string[];
      // Single values accepted for backwards compatibility; see `toArray`.
      status?: string | string[];
      priority?: string | string[];
      automationTestCoverage?: string | string[];
      folderId?: number;
      metadata?: { key: string; value: string }[];
    },
  ) {
    const query = body.query ?? body.q ?? '';
    return this.operation.execute({ projectId, query, limit: body.limit ?? 20, filters: {
      tags: body.tags,
      status: toArray(body.status),
      priority: toArray(body.priority),
      automationTestCoverage: toArray(body.automationTestCoverage),
      folderId: body.folderId,
      metadata: body.metadata,
    } });
  }
}
