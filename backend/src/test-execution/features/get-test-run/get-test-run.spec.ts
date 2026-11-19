import { describe, expect, it, vi } from 'vitest';
import { GetTestRunController } from './get-test-run.controller';

describe('GetTestRunController', () => {
  const build = () => {
    const operation = { execute: vi.fn() };
    return { operation, controller: new GetTestRunController(operation as never) };
  };

  it('includes items by default when includeItems query param is omitted', () => {
    const { controller, operation } = build();

    controller.findOne(375, '806');

    expect(operation.execute).toHaveBeenCalledWith({ id: 375, executionId: 806, includeItems: true });
  });

  it('forwards includeItems: false when includeItems=false or includeItems=0', () => {
    const { controller, operation } = build();

    controller.findOne(375, undefined, 'false');
    controller.findOne(375, '806', '0');

    expect(operation.execute).toHaveBeenNthCalledWith(1, { id: 375, executionId: undefined, includeItems: false });
    expect(operation.execute).toHaveBeenNthCalledWith(2, { id: 375, executionId: 806, includeItems: false });
  });
});

describe('GetTestRunUseCase', () => {
  it('omits the options argument when items are included', async () => {
    const { GetTestRunUseCase } = await import('./get-test-run.use-case');
    const reader = { findOne: vi.fn().mockResolvedValue({ id: 1 }) };
    const useCase = new GetTestRunUseCase(reader as never);

    await useCase.execute({ id: 375, executionId: 806, includeItems: true });
    await useCase.execute({ id: 375, includeItems: false });

    expect(reader.findOne).toHaveBeenNthCalledWith(1, 375, 806);
    expect(reader.findOne).toHaveBeenNthCalledWith(2, 375, undefined, { includeItems: false });
  });
});
