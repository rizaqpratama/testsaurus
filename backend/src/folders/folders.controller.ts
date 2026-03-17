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
import { FoldersService } from './folders.service';
import { CreateFolderDto } from './dto/create-folder.dto';
import { UpdateFolderDto } from './dto/update-folder.dto';

@Controller('projects/:projectId/folders')
export class FoldersController {
  constructor(private readonly service: FoldersService) {}

  @Get()
  findTree(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.findTree(projectId);
  }

  @Get(':id')
  findOne(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.findOneWithRelations(projectId, id);
  }

  @Post()
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateFolderDto,
  ) {
    return this.service.create(projectId, dto);
  }

  @Patch(':id')
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFolderDto,
  ) {
    return this.service.update(projectId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.remove(projectId, id);
  }
}
