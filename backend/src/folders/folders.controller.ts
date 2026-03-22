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
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';

@Controller('projects/:projectId/folders')
export class FoldersController {
  constructor(private readonly service: FoldersService) {}

  @Get()
  @RequireScope(Scope.READ_FOLDERS)
  findTree(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.findTree(projectId);
  }

  @Get(':id')
  @RequireScope(Scope.READ_FOLDERS)
  findOne(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.findOneWithRelations(projectId, id);
  }

  @Post()
  @RequireScope(Scope.WRITE_FOLDERS)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateFolderDto,
  ) {
    return this.service.create(projectId, dto);
  }

  @Patch(':id')
  @RequireScope(Scope.WRITE_FOLDERS)
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFolderDto,
  ) {
    return this.service.update(projectId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_FOLDERS)
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.remove(projectId, id);
  }
}
