import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ProductKnowledge } from '../../domain/product-knowledge';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListKnowledgeDocumentsUseCase } from './list-knowledge-documents.use-case';

@ApiTags('ProductKnowledge')
@Controller()
export class ListKnowledgeDocumentsController {
  constructor(private readonly operation: ListKnowledgeDocumentsUseCase) {}

  @Get('projects/:projectId/knowledge')
  @ApiOperation({ operationId: 'ProductKnowledgeController_findByProject', summary: undefined })
  @RequireScope([Scope.READ_TEST_CASES, Scope.READ_PRODUCT_KNOWLEDGE])
  findByProject(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
