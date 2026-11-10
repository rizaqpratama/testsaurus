import { NotFoundException } from '@nestjs/common';
import { DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogBackupFacade } from '../../public/catalog-backup.facade';

/** The project a backup operation targets; reads through the active transaction scope when there is one. */
export async function requireBackupProject(catalog: CatalogBackupFacade, transactions: DatabaseTransactionScopes, projectId: number) {
  const project = await catalog.project(projectId, transactions.current());
  if (!project) throw new NotFoundException(`Project #${projectId} not found`);
  return project;
}
