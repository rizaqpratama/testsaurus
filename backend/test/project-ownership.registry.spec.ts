import { ProjectOwnershipRegistry } from '../src/identity/public/project-ownership.registry';

describe('Project ownership registration', () => {
  it('fails closed when the owner has no registered resolver', async () => {
    await expect(new ProjectOwnershipRegistry().resolve({ kind: 'TestCase', id: 1 })).resolves.toBeNull();
  });

  it('does not let another provider replace the authoritative resolver', () => {
    const registry = new ProjectOwnershipRegistry();
    registry.register('TestCase', async () => 10);
    expect(() => registry.register('TestCase', async () => 99)).toThrow('already registered');
  });

  it('passes the reference to its owner and propagates lookup failures', async () => {
    const registry = new ProjectOwnershipRegistry();
    const resolve = vi.fn().mockResolvedValue(10);
    registry.register('TestRun', resolve);
    const reference = { kind: 'TestRun' as const, id: 4 };
    await expect(registry.resolve(reference)).resolves.toBe(10);
    expect(resolve).toHaveBeenCalledWith(reference);
    resolve.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(registry.resolve(reference)).rejects.toThrow('database unavailable');
  });
});
