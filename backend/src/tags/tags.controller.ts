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

@Controller()
export class TagsController {
  constructor(private readonly service: TagsService) {}

  @Get('projects/:projectId/tags')
  findByProject(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.findByProject(projectId);
  }

  @Post('projects/:projectId/tags')
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTagDto,
  ) {
    return this.service.create(projectId, dto);
  }

  @Patch('tags/:id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: Partial<CreateTagDto>,
  ) {
    return this.service.update(id, dto);
  }

  @Delete('tags/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
