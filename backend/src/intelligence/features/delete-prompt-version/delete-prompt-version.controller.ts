import {
  Controller,
  Delete,
  Param,
  ParseIntPipe,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { ApiExcludeController, ApiOperation } from '@nestjs/swagger';
import { DeletePromptVersionUseCase } from './delete-prompt-version.use-case';

@ApiExcludeController()
@Controller('admin/prompts')
@UseGuards(SuperAdminGuard)
export class DeletePromptVersionController {
  constructor(private readonly operation: DeletePromptVersionUseCase) {}

  @Delete('versions/:id')
  @ApiOperation({ operationId: 'PromptTemplatesController_deleteVersion', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteVersion(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
