import { Body, Controller, Param, ParseIntPipe, Patch, UseGuards } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { UpdateProjectDto } from './update-project.dto';
import { UpdateProjectUseCase } from './update-project.use-case';

@ApiTags('Projects')
@Controller('projects')
export class UpdateProjectController {
  constructor(private readonly operation: UpdateProjectUseCase) {}

  @Patch(':id')
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.operation.execute({ id, dto });
  }
}
