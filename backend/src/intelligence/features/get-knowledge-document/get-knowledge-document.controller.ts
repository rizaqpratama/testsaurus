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
import { GetKnowledgeDocumentUseCase } from './get-knowledge-document.use-case';

@ApiTags('ProductKnowledge')
@Controller()
export class GetKnowledgeDocumentController {
  constructor(private readonly operation: GetKnowledgeDocumentUseCase) {}

  @Get('knowledge/:id')
  @ApiOperation({ operationId: 'ProductKnowledgeController_findOne', summary: undefined })
  @RequireScope([Scope.READ_TEST_CASES, Scope.READ_PRODUCT_KNOWLEDGE], 'KnowledgeDocument')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
