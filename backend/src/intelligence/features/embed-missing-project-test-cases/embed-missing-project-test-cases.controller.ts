import { Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { EmbedMissingProjectTestCasesUseCase } from './embed-missing-project-test-cases.use-case';

@ApiTags('TestCases')
@Controller()
export class EmbedMissingProjectTestCasesController {
  constructor(private readonly operation: EmbedMissingProjectTestCasesUseCase) {}

  @Post('projects/:projectId/test-cases/embed-missing')
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  embedMissing(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
