import { projectIdsTransformer } from '../identity/domain/api-key.entity';

describe('projectIdsTransformer', () => {
  it('passes numeric arrays through unchanged on write', () => {
    expect(projectIdsTransformer.to([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it('passes null through unchanged on write', () => {
    expect(projectIdsTransformer.to(null)).toBeNull();
  });

  it('casts the string array Postgres returns back to numbers on read', () => {
    expect(projectIdsTransformer.from(['1', '2', '3'])).toEqual([1, 2, 3]);
  });

  it('passes null through unchanged on read', () => {
    expect(projectIdsTransformer.from(null)).toBeNull();
  });
});
