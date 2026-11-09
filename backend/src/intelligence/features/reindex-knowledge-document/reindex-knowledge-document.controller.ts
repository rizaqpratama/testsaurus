import {
  Controller,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from '@nestjs/common';
import { IdentityFacade } from '../../../identity/public/identity.facade';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ProductKnowledge } from '../../domain/product-knowledge';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReindexKnowledgeDocumentUseCase } from './reindex-knowledge-document.use-case';

@ApiTags('ProductKnowledge')
@Controller()
export class ReindexKnowledgeDocumentController {
  constructor(
    private readonly operation: ReindexKnowledgeDocumentUseCase,
    private readonly usersService: IdentityFacade,
  ) {}

  @Post('knowledge/:id/reindex')
  @ApiOperation({ operationId: 'ProductKnowledgeController_reindex', summary: undefined })
  @RequireScope([Scope.WRITE_TEST_CASES, Scope.WRITE_PRODUCT_KNOWLEDGE], 'KnowledgeDocument')
  async reindex(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    const confluenceCreds = await this.usersService.resolveConfluenceCredentials(req.user.id);
    const userCreds = confluenceCreds
      ? { confluenceToken: confluenceCreds.token, confluenceBaseUrl: confluenceCreds.baseUrl, confluenceEmail: confluenceCreds.email }
      : undefined;
    return this.operation.execute({ id, userCreds });
  }
}
