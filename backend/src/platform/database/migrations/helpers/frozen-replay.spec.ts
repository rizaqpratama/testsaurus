import { expandScenarioOutline, ScenarioOutlineExpansionError } from './outline-1761200000000';
import { buildRowTcRefId, normalizeSourceRefId } from './reference-1761200000001';

it('replays legacy alias placeholders, multiple Examples blocks and stored trailing tags', () => {
  const expanded = expandScenarioOutline('Scenario Outline: search <country_code>\nGiven country <country_code>\nExamples:\n| countryCode |\n| ID |\nExamples:\n| country_code |\n| SG |\n@next-scenario', { legacyPlaceholderAliases: true });
  expect(expanded).toMatchObject({ sourceTitle: 'search <country_code>', rows: [
    { outlineIdx: 0, sourcePosition: 0, title: 'search ID', steps: [{ index: 0, text: 'Given country ID' }] },
    { outlineIdx: 1, sourcePosition: 1, title: 'search SG', steps: [{ index: 0, text: 'Given country SG' }] },
  ] });
  expect(buildRowTcRefId(normalizeSourceRefId(' @CASE-7 '), expanded!.rows[1].outlineIdx)).toBe('CASE-7#1');
});

it('retains frozen errors and null-reference handling for historical replay', () => {
  expect(() => expandScenarioOutline('Scenario Outline: <missing>\nGiven <missing>\nExamples:\n| other |\n| ID |')).toThrow(ScenarioOutlineExpansionError);
  expect(normalizeSourceRefId('  ')).toBeNull();
  expect(buildRowTcRefId(null, 0)).toBeNull();
  expect(() => normalizeSourceRefId('CASE#1')).toThrow('Source test-case reference IDs cannot contain #');
  expect(() => buildRowTcRefId('CASE-7', -1)).toThrow('Outline row index must be a non-negative integer');
});
