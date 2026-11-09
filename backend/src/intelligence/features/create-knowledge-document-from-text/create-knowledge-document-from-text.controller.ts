import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CreateKnowledgeDocumentDto } from '../../domain/create-knowledge-document.dto';
import { ProductKnowledge } from '../../domain/product-knowledge';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateKnowledgeDocumentFromTextUseCase } from './create-knowledge-document-from-text.use-case';

@ApiTags('ProductKnowledge')
@Controller()
export class CreateKnowledgeDocumentFromTextController {
  constructor(private readonly operation: CreateKnowledgeDocumentFromTextUseCase) {}

  @Post('projects/:projectId/knowledge')
  @ApiOperation({ operationId: 'ProductKnowledgeController_createFromText', summary: undefined })
  @RequireScope([Scope.WRITE_TEST_CASES, Scope.WRITE_PRODUCT_KNOWLEDGE])
  createFromText(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateKnowledgeDocumentDto,
  ) {
    return this.operation.execute({ projectId, dto });
  }
}
