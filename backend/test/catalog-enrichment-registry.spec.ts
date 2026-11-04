import { CatalogEnrichmentRegistry } from '../src/test-management/public/catalog-enrichment.registry';

it('keeps catalog writes independent when optional enrichment is absent', () => {
  const registry = new CatalogEnrichmentRegistry();
  expect(() => {
    registry.scheduleEmbed(1);
    registry.warnDuplicate(1, 'Scenario: test', 10);
  }).not.toThrow();
});

it('registers one Intelligence supplier and rejects a duplicate', () => {
  const registry = new CatalogEnrichmentRegistry();
  const handler = { scheduleEmbed: vi.fn(), warnDuplicate: vi.fn() };
  registry.register(handler);
  expect(() => registry.register(handler)).toThrow('already registered');
  registry.scheduleEmbed(1);
  registry.warnDuplicate(1, 'Scenario: test', 10);
  expect(handler.scheduleEmbed).toHaveBeenCalledWith(1);
  expect(handler.warnDuplicate).toHaveBeenCalledWith(1, 'Scenario: test', 10);
});
