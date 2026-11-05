import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { CreateProjectDto } from './create-project.dto';
import { CreateProjectUseCase } from './create-project.use-case';

@ApiTags('Projects')
@Controller('projects')
export class CreateProjectController {
  constructor(private readonly operation: CreateProjectUseCase) {}

  @Post()
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  create(@Body() dto: CreateProjectDto) {
    return this.operation.execute({ dto });
  }
}
