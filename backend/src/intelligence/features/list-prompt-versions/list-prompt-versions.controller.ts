import { Controller, Get, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { ApiExcludeController, ApiOperation } from '@nestjs/swagger';
import { ListPromptVersionsUseCase } from './list-prompt-versions.use-case';

@ApiExcludeController()
@Controller('admin/prompts')
@UseGuards(SuperAdminGuard)
export class ListPromptVersionsController {
  constructor(private readonly operation: ListPromptVersionsUseCase) {}

  @Get('versions')
  @ApiOperation({ operationId: 'PromptTemplatesController_listVersions', summary: undefined })
  listVersions() {
    return this.operation.execute({});
  }
}
