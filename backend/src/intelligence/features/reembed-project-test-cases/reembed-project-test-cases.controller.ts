import { Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { ReembedProjectTestCasesUseCase } from './reembed-project-test-cases.use-case';

@ApiTags('TestCases')
@Controller()
export class ReembedProjectTestCasesController {
  constructor(private readonly operation: ReembedProjectTestCasesUseCase) {}

  @Post('projects/:projectId/test-cases/reembed')
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  reembedProject(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
