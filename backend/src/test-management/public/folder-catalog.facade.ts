import { Injectable } from '@nestjs/common';
import { folderRecord } from '../domain/folder-record';
import { CreateFolderUseCase } from '../features/create-folder/create-folder.use-case';
import { DeleteFolderUseCase } from '../features/delete-folder/delete-folder.use-case';
import { ListFoldersUseCase } from '../features/list-folders/list-folders.use-case';
import { ResolveFolderUseCase } from '../features/resolve-folder/resolve-folder.use-case';
import { CatalogFolderActor, CreateCatalogFolder, FolderNode, FolderRecord } from './folder-catalog.types';

@Injectable()
export class FolderCatalogFacade {
  constructor(private readonly list: ListFoldersUseCase, private readonly resolve: ResolveFolderUseCase,
    private readonly creation: CreateFolderUseCase, private readonly deletion: DeleteFolderUseCase) {}

  async findTree(projectId: number, testSuiteId?: number): Promise<FolderNode[]> {
    const copy = (node: FolderNode): FolderNode => ({ ...folderRecord(node), children: node.children.map(copy) });
    return (await this.list.execute({ projectId, testSuiteId })).map(copy);
  }
  async findOne(id: number): Promise<FolderRecord> { return folderRecord(await this.resolve.execute({ id })); }
  async create(projectId: number, dto: CreateCatalogFolder, actor?: CatalogFolderActor): Promise<FolderRecord> {
    return folderRecord(await this.creation.execute({ projectId, dto, actor }));
  }
  remove(projectId: number, id: number, actor?: CatalogFolderActor): Promise<void> { return this.deletion.execute({ projectId, id, actor }); }
}
