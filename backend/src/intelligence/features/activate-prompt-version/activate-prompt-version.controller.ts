import {
  Controller,
  Post,
  Param,
  ParseIntPipe,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ActivatePromptVersionUseCase } from './activate-prompt-version.use-case';

@ApiTags('PromptTemplates')
@Controller('admin/prompts')
@UseGuards(SuperAdminGuard)
export class ActivatePromptVersionController {
  constructor(private readonly operation: ActivatePromptVersionUseCase) {}

  @Post('versions/:id/activate')
  @ApiOperation({ operationId: 'PromptTemplatesController_activateVersion', summary: undefined })
  @HttpCode(HttpStatus.OK)
  activateVersion(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
