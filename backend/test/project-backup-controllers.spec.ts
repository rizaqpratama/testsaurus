import 'reflect-metadata';
import { BadRequestException, RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, INTERCEPTORS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { AuthGuard } from '../src/identity/public/auth.guard';
import { ProjectScopeGuard } from '../src/identity/public/project-scope.guard';
import { REQUIRED_SCOPE_KEY } from '../src/identity/public/require-scope.decorator';
import { Scope } from '../src/identity/public/scopes';
import { CreateProjectBackupController } from '../src/test-management/features/create-project-backup/create-project-backup.controller';
import { DeleteProjectBackupController } from '../src/test-management/features/delete-project-backup/delete-project-backup.controller';
import { DownloadProjectBackupController } from '../src/test-management/features/download-project-backup/download-project-backup.controller';
import { ListProjectBackupsController } from '../src/test-management/features/list-project-backups/list-project-backups.controller';
import { RestoreProjectBackupController } from '../src/test-management/features/restore-project-backup/restore-project-backup.controller';
import { ValidateProjectBackupRestoreController } from '../src/test-management/features/validate-project-backup-restore/validate-project-backup-restore.controller';

// @nestjs/swagger metadata keys (its constants module is not exported).
const API_OPERATION = 'swagger/apiOperation';
const API_USE_TAGS = 'swagger/apiUseTags';

type Route = { controller: any; handler: string; method: RequestMethod; path: string; scope: Scope; upload: boolean };
const routes: Route[] = [
  { controller: ListProjectBackupsController, handler: 'list', method: RequestMethod.GET, path: 'backups', scope: Scope.MANAGE_PROJECT_BACKUPS, upload: false },
  { controller: CreateProjectBackupController, handler: 'create', method: RequestMethod.POST, path: 'backups', scope: Scope.MANAGE_PROJECT_BACKUPS, upload: false },
  { controller: DeleteProjectBackupController, handler: 'remove', method: RequestMethod.DELETE, path: 'backups/:backupId', scope: Scope.MANAGE_PROJECT_BACKUPS, upload: false },
  { controller: DownloadProjectBackupController, handler: 'download', method: RequestMethod.GET, path: 'backups/:backupId/download', scope: Scope.MANAGE_PROJECT_BACKUPS, upload: false },
  { controller: ValidateProjectBackupRestoreController, handler: 'validate', method: RequestMethod.POST, path: 'restore/validate', scope: Scope.MANAGE_PROJECT_BACKUPS, upload: true },
  { controller: RestoreProjectBackupController, handler: 'restore', method: RequestMethod.POST, path: 'restore', scope: Scope.RESTORE_PROJECT_BACKUPS, upload: true },
];

describe('project backup controllers', () => {
  it.each(routes)('$handler keeps its method, URL, guards, scope and upload handling', ({ controller, handler, method, path, scope, upload }) => {
    const handle = controller.prototype[handler];
    expect(Reflect.getMetadata(PATH_METADATA, controller)).toBe('projects/:projectId');
    expect(Reflect.getMetadata(GUARDS_METADATA, controller)).toEqual([AuthGuard, ProjectScopeGuard]);
    expect(Reflect.getMetadata(METHOD_METADATA, handle)).toBe(method);
    expect(Reflect.getMetadata(PATH_METADATA, handle)).toBe(path);
    expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY, handle)).toMatchObject({ scopes: [scope], entityType: null, all: false, optional: false });
    expect(Boolean(Reflect.getMetadata(INTERCEPTORS_METADATA, handle)?.length)).toBe(upload);
    // The OpenAPI document must not change: the tag and operationId keep their pre-split values.
    expect(Reflect.getMetadata(API_USE_TAGS, controller)).toEqual(['ProjectBackups']);
    expect(Reflect.getMetadata(API_OPERATION, handle).operationId).toBe(`ProjectBackupsController_${handler}`);
  });

  it('requires an uploaded file for validation and restore before calling the use case', () => {
    const operation = { execute: vi.fn() };
    expect(() => new ValidateProjectBackupRestoreController(operation as never).validate(1, undefined)).toThrow(BadRequestException);
    expect(() => new RestoreProjectBackupController(operation as never).restore({ user: { id: 2 } as never }, 1, undefined)).toThrow(BadRequestException);
    expect(operation.execute).not.toHaveBeenCalled();
  });

  it('passes the archive, project and acting user to the use cases', () => {
    const operation = { execute: vi.fn().mockReturnValue('result') };
    const file = { buffer: Buffer.from('zip') } as Express.Multer.File;
    expect(new ValidateProjectBackupRestoreController(operation as never).validate(3, file)).toBe('result');
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 3, archive: file.buffer });
    expect(new RestoreProjectBackupController(operation as never).restore({ user: { id: 5 } as never }, 3, file)).toBe('result');
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 3, archive: file.buffer, actorUserId: 5 });
    expect(new RestoreProjectBackupController(operation as never).restore({ user: undefined as never }, 3, file)).toBe('result');
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 3, archive: file.buffer, actorUserId: null });
  });

  it('streams the stored archive as a ZIP attachment with its length', async () => {
    const stream = { pipe: vi.fn() };
    const operation = { execute: vi.fn().mockResolvedValue({ backup: { filename: 'p.zip' }, stream, contentLength: 12 }) };
    const headers: Record<string, unknown> = {};
    const res = { setHeader: (name: string, value: unknown) => { headers[name] = value; } };
    await new DownloadProjectBackupController(operation as never).download(3, 8, res as never);
    expect(operation.execute).toHaveBeenCalledWith({ projectId: 3, backupId: 8 });
    expect(headers).toEqual({ 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="p.zip"', 'Content-Length': 12 });
    expect(stream.pipe).toHaveBeenCalledWith(res);
  });
});
