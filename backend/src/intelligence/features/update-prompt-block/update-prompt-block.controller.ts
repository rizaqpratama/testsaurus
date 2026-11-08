import {
  Controller,
  Patch,
  Param,
  Body,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { UpdatePromptBlockDto } from './update-prompt-block.dto';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { ApiExcludeController, ApiOperation } from '@nestjs/swagger';
import { UpdatePromptBlockUseCase } from './update-prompt-block.use-case';

@ApiExcludeController()
@Controller('admin/prompts')
@UseGuards(SuperAdminGuard)
export class UpdatePromptBlockController {
  constructor(private readonly operation: UpdatePromptBlockUseCase) {}

  @Patch('versions/:versionId/blocks/:blockId')
  @ApiOperation({ operationId: 'PromptTemplatesController_updateBlock', summary: undefined })
  updateBlock(
    @Param('versionId', ParseIntPipe) versionId: number,
    @Param('blockId', ParseIntPipe) blockId: number,
    @Body() dto: UpdatePromptBlockDto,
  ) {
    return this.operation.execute({ versionId, blockId, dto });
  }
}
