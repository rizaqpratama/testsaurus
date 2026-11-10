import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ProductKnowledge } from '../../domain/product-knowledge';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateKnowledgeDocumentFromFileUseCase } from './create-knowledge-document-from-file.use-case';

@ApiTags('ProductKnowledge')
@Controller()
export class CreateKnowledgeDocumentFromFileController {
  constructor(private readonly operation: CreateKnowledgeDocumentFromFileUseCase) {}

  @Post('projects/:projectId/knowledge/upload')
  @ApiOperation({ operationId: 'ProductKnowledgeController_createFromFile', summary: undefined })
  @RequireScope([Scope.WRITE_TEST_CASES, Scope.WRITE_PRODUCT_KNOWLEDGE])
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  createFromFile(
    @Param('projectId', ParseIntPipe) projectId: number,
    @UploadedFile() file: Express.Multer.File,
    @Body('name') name: string,
    @Body('description') description?: string,
  ) {
    if (!file) throw new Error('file is required');
    if (!name?.trim()) throw new Error('name is required');
    return this.operation.execute({ projectId, name: name.trim(), description, file });
  }
}
