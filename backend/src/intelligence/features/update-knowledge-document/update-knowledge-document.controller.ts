import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
} from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateKnowledgeDocumentDto } from './update-knowledge-document.dto';
import { ProductKnowledge } from '../../domain/product-knowledge';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UpdateKnowledgeDocumentUseCase } from './update-knowledge-document.use-case';

@ApiTags('ProductKnowledge')
@Controller()
export class UpdateKnowledgeDocumentController {
  constructor(private readonly operation: UpdateKnowledgeDocumentUseCase) {}

  @Patch('knowledge/:id')
  @ApiOperation({ operationId: 'ProductKnowledgeController_update', summary: undefined })
  @RequireScope([Scope.WRITE_TEST_CASES, Scope.WRITE_PRODUCT_KNOWLEDGE], 'KnowledgeDocument')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateKnowledgeDocumentDto,
  ) {
    return this.operation.execute({ id, dto });
  }
}
