import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { CreateGenerationProfileDto, UpdateGenerationProfileDto } from './dto/create-generation-profile.dto';
import { GenerationProfilesService } from './generation-profiles.service';

@Controller()
export class GenerationProfilesController {
  constructor(private readonly service: GenerationProfilesService) {}

  @Get('projects/:projectId/generation-profiles')
  @RequireScope(Scope.READ_TEST_CASES)
  findByProject(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.findByProject(projectId);
  }

  @Post('projects/:projectId/generation-profiles')
  @RequireScope(Scope.WRITE_TEST_CASES)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateGenerationProfileDto,
  ) {
    return this.service.create(projectId, dto);
  }

  @Get('generation-profiles/:id')
  @RequireScope(Scope.READ_TEST_CASES, 'GenerationProfile')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Patch('generation-profiles/:id')
  @RequireScope(Scope.WRITE_TEST_CASES, 'GenerationProfile')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateGenerationProfileDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete('generation-profiles/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.WRITE_TEST_CASES, 'GenerationProfile')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
