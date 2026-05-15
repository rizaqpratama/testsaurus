import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import MarkdownContent from './MarkdownContent';

afterEach(cleanup);

describe('MarkdownContent', () => {
  it('renders plain paragraph text', () => {
    render(<MarkdownContent content="Hello world" />);
    expect(screen.getByText('Hello world')).toBeTruthy();
  });

  it('renders bold text as strong', () => {
    render(<MarkdownContent content="**bold** text" />);
    expect(screen.getByText('bold')).toBeTruthy();
  });

  it('renders unordered list', () => {
    render(<MarkdownContent content={'- item one\n- item two'} />);
    const list = document.querySelector('ul');
    expect(list).toBeTruthy();
    expect(list?.textContent).toContain('item one');
    expect(list?.textContent).toContain('item two');
  });

  it('renders ordered list', () => {
    render(<MarkdownContent content={'1. first\n2. second'} />);
    const list = document.querySelector('ol');
    expect(list).toBeTruthy();
    expect(list?.textContent).toContain('first');
    expect(list?.textContent).toContain('second');
  });

  it('renders headings', () => {
    render(<MarkdownContent content={'# Heading 1\n## Heading 2\n### Heading 3'} />);
    expect(document.querySelector('h1')?.textContent).toContain('Heading 1');
    expect(document.querySelector('h2')?.textContent).toContain('Heading 2');
    expect(document.querySelector('h3')?.textContent).toContain('Heading 3');
  });

  it('renders inline code', () => {
    render(<MarkdownContent content="Use `npm install` to install" />);
    expect(screen.getByText('npm install')).toBeTruthy();
  });

  it('renders code block with language label', () => {
    render(<MarkdownContent content={'```typescript\nconst x = 1;\n```'} />);
    expect(screen.getByText('typescript')).toBeTruthy();
    expect(screen.getByText('const x = 1;')).toBeTruthy();
  });

  it('renders code block with default language label when not specified', () => {
    render(<MarkdownContent content={'```\nplain code\n```'} />);
    expect(screen.getByText('code')).toBeTruthy();
  });

  it('copy button changes to Copied when clicked', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      writable: true,
      configurable: true,
    });

    render(<MarkdownContent content={"```js\nconsole.log('hi')\n```"} />);
    const copyBtn = screen.getByText('Copy');
    expect(copyBtn).toBeTruthy();

    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(screen.getByText('Copied')).toBeTruthy();
    });
    expect(writeText).toHaveBeenCalledWith("console.log('hi')");
  });

  it('renders horizontal rule', () => {
    render(<MarkdownContent content="---" />);
    expect(document.querySelector('hr')).toBeTruthy();
  });
});
