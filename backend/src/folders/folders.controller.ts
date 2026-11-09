import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  Query,
  HttpCode,
  HttpStatus,
  Req,
} from '@nestjs/common';
import { FoldersService } from './folders.service';
import { CreateFolderDto } from './dto/create-folder.dto';
import { UpdateFolderDto } from './dto/update-folder.dto';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { User } from '../users/user.entity';

@Controller('projects/:projectId/folders')
export class FoldersController {
  constructor(private readonly service: FoldersService) {}

  @Get()
  @RequireScope(Scope.READ_FOLDERS)
  findTree(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query('testSuiteId') testSuiteId?: string,
  ) {
    const suiteId = testSuiteId ? parseInt(testSuiteId, 10) : undefined;
    return this.service.findTree(projectId, suiteId);
  }

  @Get('test-case-counts')
  @RequireScope(Scope.READ_FOLDERS)
  getTestCaseCounts(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.getTestCaseCountsByFolder(projectId);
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
    @Req() req: { user?: User },
  ) {
    return this.service.create(projectId, dto, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Patch(':id')
  @RequireScope(Scope.WRITE_FOLDERS)
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFolderDto,
    @Req() req: { user?: User },
  ) {
    return this.service.update(projectId, id, dto, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_FOLDERS)
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Query('confirm') confirm: string | undefined,
    @Req() req: { user?: User },
  ) {
    return this.service.remove(projectId, id, { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null }, confirm);
  }

  @Get(':id/delete-impact')
  @RequireScope(Scope.DELETE_FOLDERS)
  deleteImpact(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.getDeleteImpact(projectId, id);
  }
}
