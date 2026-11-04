import { TypeOrmModule } from '@nestjs/typeorm';
import { Tag } from '../tags/tag.entity';
import { ListTagsUseCase } from './features/list-tags/list-tags.use-case';
import { ListTagsController } from './features/list-tags/list-tags.controller';
import { CreateTagUseCase } from './features/create-tag/create-tag.use-case';
import { CreateTagController } from './features/create-tag/create-tag.controller';
import { UpdateTagUseCase } from './features/update-tag/update-tag.use-case';
import { UpdateTagController } from './features/update-tag/update-tag.controller';
import { DeleteTagUseCase } from './features/delete-tag/delete-tag.use-case';
import { DeleteTagController } from './features/delete-tag/delete-tag.controller';
import { Module } from '@nestjs/common';
import { CatalogProjectOwnershipAdapter } from './adapters/project-ownership.adapter';
import { IdentityModule } from '../identity/identity.module';

@Module({ imports: [IdentityModule, TypeOrmModule.forFeature([Tag])], providers: [
    CatalogProjectOwnershipAdapter,
    ListTagsUseCase,
    CreateTagUseCase,
    UpdateTagUseCase,
    DeleteTagUseCase,
  ], controllers: [
    ListTagsController,
    CreateTagController,
    UpdateTagController,
    DeleteTagController,
  ] })
export class TestManagementModule {}
