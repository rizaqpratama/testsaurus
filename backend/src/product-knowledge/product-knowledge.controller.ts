import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { IdentityFacade } from '../identity/public/identity.facade';
import { IdentityPrincipal as User } from '../identity/public/identity.types';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { CreateKnowledgeDocumentDto } from './dto/create-knowledge-document.dto';
import { UpdateKnowledgeDocumentDto } from './dto/update-knowledge-document.dto';
import { ProductKnowledgeService } from './product-knowledge.service';

@Controller()
export class ProductKnowledgeController {
  constructor(
    private readonly service: ProductKnowledgeService,
    private readonly usersService: IdentityFacade,
  ) {}

  @Get('projects/:projectId/knowledge')
  @RequireScope([Scope.READ_TEST_CASES, Scope.READ_PRODUCT_KNOWLEDGE])
  findByProject(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.findByProject(projectId);
  }

  @Post('projects/:projectId/knowledge')
  @RequireScope([Scope.WRITE_TEST_CASES, Scope.WRITE_PRODUCT_KNOWLEDGE])
  createFromText(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateKnowledgeDocumentDto,
  ) {
    return this.service.createFromText(projectId, dto);
  }

  @Post('projects/:projectId/knowledge/upload')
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
    return this.service.createFromFile(projectId, name.trim(), description, file);
  }

  @Post('projects/:projectId/knowledge/confluence')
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
    return this.service.createFromConfluence(projectId, body.name, body.description, body.url, userCreds);
  }

  @Get('knowledge/:id')
  @RequireScope([Scope.READ_TEST_CASES, Scope.READ_PRODUCT_KNOWLEDGE], 'KnowledgeDocument')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Get('knowledge/:id/content')
  @RequireScope([Scope.READ_TEST_CASES, Scope.READ_PRODUCT_KNOWLEDGE], 'KnowledgeDocument')
  getContent(@Param('id', ParseIntPipe) id: number) {
    return this.service.getContent(id);
  }

  @Patch('knowledge/:id')
  @RequireScope([Scope.WRITE_TEST_CASES, Scope.WRITE_PRODUCT_KNOWLEDGE], 'KnowledgeDocument')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateKnowledgeDocumentDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete('knowledge/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope([Scope.DELETE_TEST_CASES, Scope.DELETE_PRODUCT_KNOWLEDGE], 'KnowledgeDocument')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  @Post('knowledge/:id/reindex')
  @RequireScope([Scope.WRITE_TEST_CASES, Scope.WRITE_PRODUCT_KNOWLEDGE], 'KnowledgeDocument')
  async reindex(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    const confluenceCreds = await this.usersService.resolveConfluenceCredentials(req.user.id);
    const userCreds = confluenceCreds
      ? { confluenceToken: confluenceCreds.token, confluenceBaseUrl: confluenceCreds.baseUrl, confluenceEmail: confluenceCreds.email }
      : undefined;
    return this.service.reindex(id, userCreds);
  }
}
