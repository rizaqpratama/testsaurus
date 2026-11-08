import {
  Controller,
  Post,
  Param,
  Body,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { CreatePromptVersionDto } from './create-prompt-version.dto';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { ApiExcludeController, ApiOperation } from '@nestjs/swagger';
import { ClonePromptVersionUseCase } from './clone-prompt-version.use-case';

@ApiExcludeController()
@Controller('admin/prompts')
@UseGuards(SuperAdminGuard)
export class ClonePromptVersionController {
  constructor(private readonly operation: ClonePromptVersionUseCase) {}

  @Post('versions/:id/clone')
  @ApiOperation({ operationId: 'PromptTemplatesController_cloneVersion', summary: undefined })
  cloneVersion(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreatePromptVersionDto,
  ) {
    return this.operation.execute({ sourceId: id, label: dto.label });
  }
}
