'use client';

import { useState, type ReactElement } from 'react';
import ReactMarkdown from 'react-markdown';

function CodeBlock({ language, children }: { language: string; children: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(children).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-gray-200 text-xs dark:border-gray-700">
      <div className="flex items-center justify-between border-b border-gray-200 bg-gray-100 px-3 py-1.5 dark:border-gray-700 dark:bg-gray-800">
        <span className="font-mono text-[10px] text-gray-500 dark:text-gray-400">
          {language || 'code'}
        </span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 text-[10px] text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
        >
          {copied ? (
            <>
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Copied
            </>
          ) : (
            <>
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto bg-gray-50 p-3 leading-relaxed dark:bg-gray-950">
        <code className="whitespace-pre font-mono text-gray-800 dark:text-gray-200">{children}</code>
      </pre>
    </div>
  );
}

export default function MarkdownContent({ content }: { content: string }) {
  return (
    <ReactMarkdown
      components={{
        pre({ children }) {
          const codeEl = children as ReactElement<{ className?: string; children?: string }>;
          const className = codeEl?.props?.className ?? '';
          const language = className.replace('language-', '');
          const code = String(codeEl?.props?.children ?? '').replace(/\n$/, '');
          return <CodeBlock language={language} children={code} />;
        },
        code({ children }) {
          return (
            <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] text-gray-800 dark:bg-gray-800 dark:text-gray-200">
              {children}
            </code>
          );
        },
        p({ children }) {
          return <p className="mb-2 last:mb-0 leading-relaxed">{children}</p>;
        },
        ul({ children }) {
          return <ul className="mb-2 ml-4 list-disc space-y-1">{children}</ul>;
        },
        ol({ children }) {
          return <ol className="mb-2 ml-4 list-decimal space-y-1">{children}</ol>;
        },
        li({ children }) {
          return <li className="leading-relaxed">{children}</li>;
        },
        strong({ children }) {
          return <strong className="font-semibold">{children}</strong>;
        },
        h1({ children }) {
          return <h1 className="mb-2 mt-3 text-base font-bold first:mt-0">{children}</h1>;
        },
        h2({ children }) {
          return <h2 className="mb-1.5 mt-3 text-sm font-bold first:mt-0">{children}</h2>;
        },
        h3({ children }) {
          return <h3 className="mb-1 mt-2 text-sm font-semibold first:mt-0">{children}</h3>;
        },
        hr() {
          return <hr className="my-3 border-gray-200 dark:border-gray-700" />;
        },
      }}
    >
      {content}
    </ReactMarkdown>
  );
}
