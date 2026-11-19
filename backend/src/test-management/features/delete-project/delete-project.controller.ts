import { Controller, Delete, HttpCode, HttpStatus, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';

import { DeleteProjectUseCase } from './delete-project.use-case';

@ApiTags('Projects')
@Controller('projects')
export class DeleteProjectController {
  constructor(private readonly operation: DeleteProjectUseCase) {}

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
