import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { TagsService } from './tags.service';
import { CreateTagDto } from './dto/create-tag.dto';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';

@Controller()
export class TagsController {
  constructor(private readonly service: TagsService) {}

  @Get('projects/:projectId/tags')
  @RequireScope(Scope.READ_TAGS)
  findByProject(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.findByProject(projectId);
  }

  @Post('projects/:projectId/tags')
  @RequireScope(Scope.WRITE_TAGS)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTagDto,
  ) {
    return this.service.create(projectId, dto);
  }

  @Patch('tags/:id')
  @RequireScope(Scope.WRITE_TAGS, 'Tag')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: Partial<CreateTagDto>,
  ) {
    return this.service.update(id, dto);
  }

  @Delete('tags/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_TAGS, 'Tag')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
