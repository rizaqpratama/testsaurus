import {
  Body,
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
import { CreateKnowledgeDocumentFromConfluenceUseCase } from './create-knowledge-document-from-confluence.use-case';

@ApiTags('ProductKnowledge')
@Controller()
export class CreateKnowledgeDocumentFromConfluenceController {
  constructor(
    private readonly operation: CreateKnowledgeDocumentFromConfluenceUseCase,
    private readonly usersService: IdentityFacade,
  ) {}

  @Post('projects/:projectId/knowledge/confluence')
  @ApiOperation({ operationId: 'ProductKnowledgeController_createFromConfluence', summary: undefined })
  @RequireScope([Scope.WRITE_TEST_CASES, Scope.WRITE_PRODUCT_KNOWLEDGE])
  async createFromConfluence(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: { name: string; description?: string; url: string },
    @Req() req: { user: User },
  ) {
    const confluenceCreds = await this.usersService.resolveConfluenceCredentials(req.user.id);
    const userCreds = confluenceCreds
      ? { confluenceToken: confluenceCreds.token, confluenceBaseUrl: confluenceCreds.baseUrl, confluenceEmail: confluenceCreds.email }
      : undefined;
    return this.operation.execute({ projectId, name: body.name, description: body.description, url: body.url, userCreds });
  }
}
