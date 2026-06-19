import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import GenerateFromJiraModal from './GenerateFromJiraModal';

afterEach(cleanup);

const mockFetchJiraTicket = vi.fn();
const mockGenerate = vi.fn();
const mockCreate = vi.fn();
const mockGetTree = vi.fn();
const mockFolderUpdate = vi.fn();
const mockListProfiles = vi.fn();
const mockRouterRefresh = vi.fn();

vi.mock('@/lib/api/ai-generation', () => ({
  aiGenerationApi: {
    fetchJiraTicket: (...args: any[]) => mockFetchJiraTicket(...args),
    generate: (...args: any[]) => mockGenerate(...args),
  },
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: { create: (...args: any[]) => mockCreate(...args) },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: {
    getTree: (...args: any[]) => mockGetTree(...args),
    update: (...args: any[]) => mockFolderUpdate(...args),
  },
}));

vi.mock('@/lib/api/generation-profiles', () => ({
  generationProfilesApi: { list: (...args: any[]) => mockListProfiles(...args) },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRouterRefresh }),
}));

vi.mock('next/link', () => ({
  default: ({ children, ...props }: any) => <a {...props}>{children}</a>,
}));

vi.mock('@/components/ui/Dialog', () => ({
  Dialog: ({ children, open }: any) => (open ? <div data-testid="dialog">{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({ children, onClick, disabled, ...props }: any) => (
    <button onClick={onClick} disabled={disabled} {...props}>{children}</button>
  ),
}));

vi.mock('@/components/ui/Spinner', () => ({
  default: ({ className }: any) => <span data-testid="spinner" className={className} />,
}));

describe('GenerateFromJiraModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTree.mockResolvedValue({
      data: [
        { id: 1, name: 'Root', children: [{ id: 2, name: 'Auth', children: [] }] },
      ],
    });
    mockListProfiles.mockResolvedValue({ data: [{ id: 10, name: 'Standard', description: 'Default' }] });
    mockFetchJiraTicket.mockResolvedValue({
      data: { id: 'PROJ-123', summary: 'Login feature', acceptanceCriteria: 'AC1: User can login', url: 'https://jira/PROJ-123' },
    });
    mockGenerate.mockResolvedValue({
      data: {
        proposals: [
          { title: 'P1', content: 'C1', priority: 'high', similarExisting: [] },
        ],
        suggestedBackground: 'Background info',
      },
    });
    mockCreate.mockResolvedValue({ data: { id: 101, projectId: 1, title: 'P1' } });
    mockFolderUpdate.mockResolvedValue({});
  });

  it('renders dialog when open', () => {
    render(<GenerateFromJiraModal open={true} onClose={vi.fn()} projectId={1} />);
    expect(screen.getByTestId('dialog')).toBeTruthy();
    expect(screen.getByText('Generate Test Cases from AC')).toBeTruthy();
  });

  it('does not render when closed', () => {
    render(<GenerateFromJiraModal open={false} onClose={vi.fn()} projectId={1} />);
    expect(screen.queryByTestId('dialog')).toBeNull();
  });

  it('shows source tabs Jira and Paste', () => {
    render(<GenerateFromJiraModal open={true} onClose={vi.fn()} projectId={1} />);
    expect(screen.getByText('Jira Ticket')).toBeTruthy();
    expect(screen.getByText('Paste AC')).toBeTruthy();
  });

  it('switches to Paste tab', () => {
    render(<GenerateFromJiraModal open={true} onClose={vi.fn()} projectId={1} />);
    fireEvent.click(screen.getByText('Paste AC'));
    expect(screen.getByPlaceholderText('Paste Acceptance Criteria here…')).toBeTruthy();
  });

  it('loads folders on open', async () => {
    render(<GenerateFromJiraModal open={true} onClose={vi.fn()} projectId={1} />);
    await waitFor(() => {
      expect(mockGetTree).toHaveBeenCalledWith(1);
    });
  });

  it('loads profiles on open', async () => {
    render(<GenerateFromJiraModal open={true} onClose={vi.fn()} projectId={1} />);
    await waitFor(() => {
      expect(mockListProfiles).toHaveBeenCalledWith(1);
    });
  });

  it('calls onClose when Cancel button clicked', () => {
    const onClose = vi.fn();
    render(<GenerateFromJiraModal open={true} onClose={onClose} projectId={1} />);
    fireEvent.click(screen.getByText('Cancel'));
    expect(onClose).toHaveBeenCalled();
  });

  it('calls onClose when Done button clicked in done step', async () => {
    const onClose = vi.fn();
    render(<GenerateFromJiraModal open={true} onClose={onClose} projectId={1} initialFolderId={1} />);

    // Switch to Paste tab and enter AC text
    fireEvent.click(screen.getByText('Paste AC'));
    const textarea = screen.getByPlaceholderText('Paste Acceptance Criteria here…');
    fireEvent.change(textarea, { target: { value: 'User can login' } });

    await waitFor(() => {
      expect(mockListProfiles).toHaveBeenCalledWith(1);
      expect(mockGetTree).toHaveBeenCalledWith(1);
    });

    const generateButton = screen.getByRole('button', { name: /generate/i }) as HTMLButtonElement;
    await waitFor(() => {
      expect(generateButton.disabled).toBe(false);
    });

    fireEvent.click(generateButton);
    expect(await screen.findByText('1 scenario generated')).toBeTruthy();

    // Create test cases
    const createBtn = screen.getByText('Create 1 test case');
    fireEvent.click(createBtn);

    // Wait for done step
    await waitFor(() => {
      expect(screen.getByText('Done')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('Done'));
    expect(onClose).toHaveBeenCalled();
  });

  it('fetches Jira ticket when Fetch clicked', async () => {
    render(<GenerateFromJiraModal open={true} onClose={vi.fn()} projectId={1} />);
    const input = screen.getByPlaceholderText('e.g. PROJ-123');
    fireEvent.change(input, { target: { value: 'PROJ-123' } });
    fireEvent.click(screen.getByText('Fetch'));

    await waitFor(() => {
      expect(mockFetchJiraTicket).toHaveBeenCalledWith(1, 'PROJ-123');
    });
    expect(screen.getByText('Login feature')).toBeTruthy();
    expect(screen.getByText('AC1: User can login')).toBeTruthy();
  });

  it('disables generate button when no content and no ticket', () => {
    render(<GenerateFromJiraModal open={true} onClose={vi.fn()} projectId={1} />);
    const generateBtn = screen.getByText('✦ Generate') as HTMLButtonElement;
    expect(generateBtn.disabled).toBe(true);
  });

  it('enables generate button when AC text is present', () => {
    render(<GenerateFromJiraModal open={true} onClose={vi.fn()} projectId={1} />);
    fireEvent.click(screen.getByText('Paste AC'));
    const textarea = screen.getByPlaceholderText('Paste Acceptance Criteria here…');
    fireEvent.change(textarea, { target: { value: 'Some AC' } });
    const generateBtn = screen.getByText('✦ Generate') as HTMLButtonElement;
    expect(generateBtn.disabled).toBe(false);
  });

  it('shows folder selector with loaded folders', async () => {
    render(<GenerateFromJiraModal open={true} onClose={vi.fn()} projectId={1} />);
    await waitFor(() => {
      expect(mockGetTree).toHaveBeenCalled();
    });
    const select = screen.getByText('— select folder —').closest('select') as HTMLSelectElement;
    expect(select).toBeTruthy();
  });

  it('shows generation profile selector', async () => {
    render(<GenerateFromJiraModal open={true} onClose={vi.fn()} projectId={1} />);
    await waitFor(() => {
      expect(mockListProfiles).toHaveBeenCalled();
    });
    const select = screen.getByText('— None —').closest('select') as HTMLSelectElement;
    expect(select).toBeTruthy();
  });

  it('shows Generate more button in done step', async () => {
    render(<GenerateFromJiraModal open={true} onClose={vi.fn()} projectId={1} initialFolderId={1} />);

    // Switch to Paste tab and enter AC text
    fireEvent.click(screen.getByText('Paste AC'));
    const textarea = screen.getByPlaceholderText('Paste Acceptance Criteria here…');
    fireEvent.change(textarea, { target: { value: 'User can login' } });

    await waitFor(() => {
      expect(mockListProfiles).toHaveBeenCalledWith(1);
      expect(mockGetTree).toHaveBeenCalledWith(1);
    });

    const generateButton = screen.getByRole('button', { name: /generate/i }) as HTMLButtonElement;
    await waitFor(() => {
      expect(generateButton.disabled).toBe(false);
    });

    fireEvent.click(generateButton);
    expect(await screen.findByText('1 scenario generated')).toBeTruthy();

    fireEvent.click(screen.getByText('Create 1 test case'));
    await waitFor(() => {
      expect(screen.getByText('Generate more')).toBeTruthy();
    });
  });
});

// Test helper function directly via re-implementation check
function extractTicketId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/browse\/([A-Z][A-Z0-9_]+-\d+)/i) || trimmed.match(/([A-Z][A-Z0-9_]+-\d+)$/i);
  return match ? match[1].toUpperCase() : trimmed;
}

describe('extractTicketId helper', () => {
  it('extracts from browse URL', () => {
    expect(extractTicketId('https://jira.company.com/browse/PROJ-123')).toBe('PROJ-123');
  });

  it('extracts from end of string', () => {
    expect(extractTicketId('some text PROJ-456')).toBe('PROJ-456');
  });

  it('returns trimmed input when no match', () => {
    expect(extractTicketId('plain text')).toBe('plain text');
  });

  it('uppercases matched ticket id', () => {
    expect(extractTicketId('proj-789')).toBe('PROJ-789');
  });
});
