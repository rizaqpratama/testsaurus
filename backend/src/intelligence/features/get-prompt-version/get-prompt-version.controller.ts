import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetPromptVersionUseCase } from './get-prompt-version.use-case';

@ApiTags('PromptTemplates')
@Controller('admin/prompts')
@UseGuards(SuperAdminGuard)
export class GetPromptVersionController {
  constructor(private readonly operation: GetPromptVersionUseCase) {}

  @Get('versions/:id')
  @ApiOperation({ operationId: 'PromptTemplatesController_findOne', summary: undefined })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
