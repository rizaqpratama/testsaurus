import { test, expect, data } from '../src/catalog-fixture';

// Successful persistence belongs to J01. Keep validation independent so an
// earlier happy-path failure cannot hide rejected-write regressions.
test('J07: invalid create and update requests leave the existing catalog unchanged', async ({ request, catalog, member }) => {
  const url = `${member.apiURL}/test-cases/${catalog.testCase.id}`;
  const before = await data(await request.get(url, { headers: member.headers }));
  expect((await request.patch(url, {
    headers: member.headers, data: { title: 'Should not persist', priority: 'invalid', metadata: [{ key: 'area', value: 'invalid' }] },
  })).status()).toBe(400);
  expect((await request.post(`${member.apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers, data: { title: '', content: 'Scenario: invalid\n  Given a cart' },
  })).status()).toBe(400);
  expect(await data(await request.get(url, { headers: member.headers }))).toEqual(before);
  const cases = await data<Array<{ id: number }>>(await request.get(`${member.apiURL}/folders/${catalog.folder.id}/test-cases`, { headers: member.headers }));
  expect(cases.map(item => item.id)).toEqual([catalog.testCase.id]);
});
