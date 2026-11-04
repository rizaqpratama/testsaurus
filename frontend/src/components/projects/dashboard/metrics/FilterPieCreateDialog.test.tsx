import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import FilterPieCreateDialog from './FilterPieCreateDialog';
import { tagsApi } from '@/lib/api/tags';
import { testCasesApi } from '@/lib/api/test-cases';
vi.mock('@/lib/api/tags', () => ({ tagsApi: { listByProject: vi.fn().mockResolvedValue({ data: [{ id: 7, name: 'Smoke', projectId: 42, color: '' }] }) } }));
vi.mock('@/lib/api/test-cases', () => ({ testCasesApi: { getMetadataKeys: vi.fn().mockResolvedValue({ data: [{ key: 'browser', values: ['Chrome'] }] }) } }));
afterEach(cleanup);

it('starts with one segment, validates names and title, and keeps filters independent with stable IDs', async () => {
  const onAdd = vi.fn();
  render(<FilterPieCreateDialog projectId={42} count={0} onAdd={onAdd} onClose={vi.fn()} />);
  expect((screen.getByLabelText('Widget title') as HTMLInputElement).value).toBe('Pie Chart');
  expect((screen.getByLabelText('Segment 1 name') as HTMLInputElement).value).toBe('Segment 1');
  expect((screen.getByRole('button', { name: 'Remove segment 1' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Segment 1 name'), { target: { value: '  ' } });
  expect((screen.getByRole('button', { name: 'Add widget' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Segment 1 name'), { target: { value: 'Critical smoke' } });
  fireEvent.change(screen.getByLabelText('Search test cases'), { target: { value: 'login' } });
  fireEvent.click(screen.getByRole('button', { name: 'critical' }));
  fireEvent.click(screen.getByRole('button', { name: 'active' }));
  fireEvent.click(screen.getByRole('button', { name: 'Auto' }));
  fireEvent.click(screen.getByRole('button', { name: /Advanced Filter/ }));
  await waitFor(() => expect(tagsApi.listByProject).toHaveBeenCalledWith(42));
  fireEvent.focus(screen.getByLabelText('Tags'));
  fireEvent.click(await screen.findByRole('button', { name: 'Smoke' }));
  fireEvent.change(screen.getByLabelText('Metadata key'), { target: { value: 'browser' } });
  fireEvent.change(screen.getByLabelText('Metadata value'), { target: { value: 'Chrome' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(testCasesApi.getMetadataKeys).toHaveBeenCalledWith(42);
  fireEvent.click(screen.getByRole('button', { name: 'Add segment' }));
  expect((screen.getByLabelText('Search test cases') as HTMLInputElement).value).toBe('');
  fireEvent.change(screen.getByLabelText('Search test cases'), { target: { value: 'checkout' } });
  fireEvent.click(screen.getByRole('button', { name: 'Filters for segment 1' }));
  expect((screen.getByLabelText('Search test cases') as HTMLInputElement).value).toBe('login');
  expect(onAdd).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
  const added = onAdd.mock.calls[0][0];
  expect(added.metricConfig.segments[0].filter).toEqual({ q: 'login', status: ['active'], priority: ['critical'], coverage: ['auto'], tags: ['Smoke'], metadata: [{ key: 'browser', value: 'Chrome' }] });
  expect(added.metricConfig.segments[1].filter.q).toBe('checkout');
  expect(new Set(added.metricConfig.segments.map((s: { id: string }) => s.id)).size).toBe(2);
});

it('limits segments to ten and preserves remaining identities when removing a middle segment', () => {
  const onAdd = vi.fn();
  render(<FilterPieCreateDialog projectId={1} count={0} onAdd={onAdd} onClose={vi.fn()} />);
  for (let i = 1; i < 10; i++) fireEvent.click(screen.getByRole('button', { name: 'Add segment' }));
  expect((screen.getByRole('button', { name: 'Add segment' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
  const initial = onAdd.mock.calls[0][0].metricConfig.segments;
  fireEvent.click(screen.getByRole('button', { name: 'Remove segment 2' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add widget' }));
  expect(onAdd.mock.calls[1][0].metricConfig.segments.map((s: { id: string }) => s.id)).toEqual(initial.filter((_: unknown, i: number) => i !== 1).map((s: { id: string }) => s.id));
});

it.each(['Cancel', 'Escape', 'Close dialog'])('discards configuration through %s without inserting anything', async method => {
  const onClose = vi.fn(), onAdd = vi.fn();
  render(<FilterPieCreateDialog projectId={1} count={0} onAdd={onAdd} onClose={onClose} />);
  fireEvent.change(screen.getByLabelText('Widget title'), { target: { value: 'Unsaved' } });
  if (method === 'Escape') fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  else fireEvent.click(screen.getByRole('button', { name: method }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(onAdd).not.toHaveBeenCalled();
});

it('retains the 120-character title and 80-character segment limits and blocks insertion at 30 widgets', () => {
  render(<FilterPieCreateDialog projectId={1} count={30} onAdd={vi.fn()} onClose={vi.fn()} />);
  expect(screen.getByLabelText('Widget title').getAttribute('maxlength')).toBe('120');
  expect(screen.getByLabelText('Segment 1 name').getAttribute('maxlength')).toBe('80');
  expect((within(screen.getByRole('dialog')).getByRole('button', { name: 'Add widget' }) as HTMLButtonElement).disabled).toBe(true);
});
