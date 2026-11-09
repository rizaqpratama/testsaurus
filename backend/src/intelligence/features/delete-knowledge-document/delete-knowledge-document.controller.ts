import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ProductKnowledge } from '../../domain/product-knowledge';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DeleteKnowledgeDocumentUseCase } from './delete-knowledge-document.use-case';

@ApiTags('ProductKnowledge')
@Controller()
export class DeleteKnowledgeDocumentController {
  constructor(private readonly operation: DeleteKnowledgeDocumentUseCase) {}

  @Delete('knowledge/:id')
  @ApiOperation({ operationId: 'ProductKnowledgeController_remove', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope([Scope.DELETE_TEST_CASES, Scope.DELETE_PRODUCT_KNOWLEDGE], 'KnowledgeDocument')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
