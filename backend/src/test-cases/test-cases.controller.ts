import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Put,
  Body,
  Param,
  Query,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { TestCasesService } from './test-cases.service';
import { CreateTestCaseDto } from './dto/create-test-case.dto';
import { UpdateTestCaseDto } from './dto/update-test-case.dto';
import { TestCaseQueryDto } from './dto/test-case-query.dto';

@Controller()
export class TestCasesController {
  constructor(private readonly service: TestCasesService) {}

  @Get('test-cases')
  search(@Query() query: TestCaseQueryDto) {
    return this.service.search(query);
  }

  @Get('projects/:projectId/test-cases')
  findByProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: TestCaseQueryDto,
  ) {
    return this.service.findByProject(projectId, query);
  }

  @Get('folders/:folderId/test-cases')
  findByFolder(
    @Param('folderId', ParseIntPipe) folderId: number,
    @Query() query: TestCaseQueryDto,
  ) {
    return this.service.findByFolder(folderId, query);
  }

  @Post('folders/:folderId/test-cases')
  create(
    @Param('folderId', ParseIntPipe) folderId: number,
    @Body() dto: CreateTestCaseDto,
  ) {
    return this.service.create(folderId, dto);
  }

  @Get('test-cases/:id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Patch('test-cases/:id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestCaseDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete('test-cases/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  @Get('test-cases/:id/metadata')
  getMetadata(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id).then((tc) => tc.metadata);
  }

  @Put('test-cases/:id/metadata')
  upsertMetadata(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { items: { key: string; value: string }[] },
  ) {
    return this.service.upsertMetadata(id, body.items || []);
  }

  @Delete('test-cases/:id/metadata/:key')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteMetadataKey(
    @Param('id', ParseIntPipe) id: number,
    @Param('key') key: string,
  ) {
    return this.service.deleteMetadataKey(id, key);
  }

  @Post('test-cases/:testCaseId/tags/:tagId')
  addTag(
    @Param('testCaseId', ParseIntPipe) testCaseId: number,
    @Param('tagId', ParseIntPipe) tagId: number,
  ) {
    return this.service.addTag(testCaseId, tagId);
  }

  @Delete('test-cases/:testCaseId/tags/:tagId')
  removeTag(
    @Param('testCaseId', ParseIntPipe) testCaseId: number,
    @Param('tagId', ParseIntPipe) tagId: number,
  ) {
    return this.service.removeTag(testCaseId, tagId);
  }
}
