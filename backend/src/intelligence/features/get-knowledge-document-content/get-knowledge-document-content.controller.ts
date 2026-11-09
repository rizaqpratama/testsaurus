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
import { GetKnowledgeDocumentContentUseCase } from './get-knowledge-document-content.use-case';

@ApiTags('ProductKnowledge')
@Controller()
export class GetKnowledgeDocumentContentController {
  constructor(private readonly operation: GetKnowledgeDocumentContentUseCase) {}

  @Get('knowledge/:id/content')
  @ApiOperation({ operationId: 'ProductKnowledgeController_getContent', summary: undefined })
  @RequireScope([Scope.READ_TEST_CASES, Scope.READ_PRODUCT_KNOWLEDGE], 'KnowledgeDocument')
  getContent(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
