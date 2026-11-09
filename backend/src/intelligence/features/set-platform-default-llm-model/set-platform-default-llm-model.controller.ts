import {
  Body,
  Controller,
  Put,
  UseGuards,
} from '@nestjs/common';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { SetPlatformDefaultDto } from './set-platform-default.dto';
import { ApiExcludeController, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SetPlatformDefaultLlmModelUseCase } from './set-platform-default-llm-model.use-case';

@ApiExcludeController()
@Controller('admin')
@UseGuards(SuperAdminGuard)
export class SetPlatformDefaultLlmModelController {
  constructor(private readonly operation: SetPlatformDefaultLlmModelUseCase) {}

  @Put('llm-platform-settings')
  @ApiOperation({ operationId: 'AdminLlmModelCardsController_setDefault', summary: undefined })
  setDefault(@Body() dto: SetPlatformDefaultDto) {
    return this.operation.execute({ cardId: dto.defaultSystemModelCardId });
  }
}
