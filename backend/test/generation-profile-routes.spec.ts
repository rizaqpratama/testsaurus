import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { REQUIRED_SCOPE_KEY } from '../src/identity/public/require-scope.decorator';
import { Scope } from '../src/identity/public/scopes';
import { CreateGenerationProfileController } from '../src/intelligence/features/create-generation-profile/create-generation-profile.controller';
import { DeleteGenerationProfileController } from '../src/intelligence/features/delete-generation-profile/delete-generation-profile.controller';
import { GetGenerationProfileController } from '../src/intelligence/features/get-generation-profile/get-generation-profile.controller';
import { ListGenerationProfilesController } from '../src/intelligence/features/list-generation-profiles/list-generation-profiles.controller';
import { UpdateGenerationProfileController } from '../src/intelligence/features/update-generation-profile/update-generation-profile.controller';

describe('Generation profile routes', () => {
  const op = () => ({ execute: vi.fn().mockResolvedValue('result') });

  it('lists the profiles of a project', async () => {
    const operation = op();
    await expect(new ListGenerationProfilesController(operation as never).findByProject(10)).resolves.toBe('result');
    expect(operation.execute).toHaveBeenCalledWith({ projectId: 10 });
  });

  it('creates a profile for a project', async () => {
    const operation = op();
    const dto = { name: 'Strict BDD', description: 'Guidance', content: 'Use Given/When/Then.' };
    await new CreateGenerationProfileController(operation as never).create(10, dto);
    expect(operation.execute).toHaveBeenCalledWith({ projectId: 10, dto });
  });

  it('reads, updates and deletes a profile by id', async () => {
    const get = op(); const update = op(); const remove = op();
    await new GetGenerationProfileController(get as never).findOne(1);
    await new UpdateGenerationProfileController(update as never).update(1, { description: 'Updated' });
    await new DeleteGenerationProfileController(remove as never).remove(1);
    expect(get.execute).toHaveBeenCalledWith({ id: 1 });
    expect(update.execute).toHaveBeenCalledWith({ id: 1, dto: { description: 'Updated' } });
    expect(remove.execute).toHaveBeenCalledWith({ id: 1 });
  });

  it('requires read scope to view and write scope to change profiles', () => {
    const scopes = (handler: unknown) => Reflect.getMetadata(REQUIRED_SCOPE_KEY, handler as never).scopes;
    expect(scopes(ListGenerationProfilesController.prototype.findByProject)).toEqual([Scope.READ_TEST_CASES]);
    expect(scopes(GetGenerationProfileController.prototype.findOne)).toEqual([Scope.READ_TEST_CASES]);
    for (const handler of [CreateGenerationProfileController.prototype.create, UpdateGenerationProfileController.prototype.update, DeleteGenerationProfileController.prototype.remove]) {
      expect(scopes(handler)).toEqual([Scope.WRITE_TEST_CASES]);
    }
  });
});
