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
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { v4 as uuidv4 } from 'uuid';
import { TestRunsService } from './test-runs.service';
import { CreateTestRunDto } from './dto/create-test-run.dto';
import { UpdateTestRunDto } from './dto/update-test-run.dto';
import { UpdateTestRunItemDto } from './dto/update-test-run-item.dto';

const multerStorage = diskStorage({
  destination: './uploads',
  filename: (_req, file, cb) => {
    const ext = extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

@Controller()
export class TestRunsController {
  constructor(private readonly service: TestRunsService) {}

  @Get('projects/:projectId/test-runs')
  findByProject(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.findByProject(projectId);
  }

  @Post('projects/:projectId/test-runs')
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTestRunDto,
  ) {
    return this.service.create(projectId, dto);
  }

  @Get('test-runs/:id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Patch('test-runs/:id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestRunDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete('test-runs/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  @Patch('test-run-items/:id')
  updateItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestRunItemDto,
  ) {
    return this.service.updateItem(id, dto);
  }

  @Post('test-run-items/:id/artifacts')
  @UseInterceptors(FileInterceptor('file', { storage: multerStorage }))
  uploadArtifact(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
    @Body('stepIndex') stepIndex?: string,
  ) {
    return this.service.uploadArtifact(id, file, stepIndex != null ? Number(stepIndex) : null);
  }

  @Delete('test-run-artifacts/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteArtifact(@Param('id', ParseIntPipe) id: number) {
    return this.service.deleteArtifact(id);
  }
}
