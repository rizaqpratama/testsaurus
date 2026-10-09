interface ExecutionFailureDetailsProps {
  message?: string | null;
  trace?: string | null;
  className?: string;
  summaryClassName?: string;
}

function readableFailureText(value?: string | null): string {
  // JUnit messages may retain XML character references inside their text.
  return (value ?? '')
    .replace(/&#(?:0*10|x0*a);/gi, '\n')
    .replace(/&#(?:0*13|x0*d);/gi, '\r')
    .replace(/&#(?:0*9|x0*9);/gi, '\t')
    .replace(/\r\n?/g, '\n')
    .trim();
}

export default function ExecutionFailureDetails({
  message,
  trace,
  className = '',
  summaryClassName = 'text-[var(--foreground)]',
}: ExecutionFailureDetailsProps) {
  const fullMessage = readableFailureText(message);
  const fullTrace = readableFailureText(trace);
  if (!fullMessage && !fullTrace) return null;

  const lines = (fullMessage || fullTrace).split('\n').map((line) => line.trim()).filter(Boolean);
  let firstLine = lines[0];
  if (/^Traceback\b/.test(firstLine)) {
    // Python traces put the exception below the stack frames.
    firstLine = lines.findLast((line) => /^(?:E\s+)?[\w.]*?(?:Error|Exception|Failure):/.test(line))
      ?.replace(/^E\s+/, '') ?? 'Execution failed. Expand the stack trace for details.';
  }
  const summary = firstLine.length > 300 ? `${firstLine.slice(0, 299).trimEnd()}…` : firstLine;

  let details = fullTrace;
  if (fullMessage && fullMessage !== summary) {
    if (!fullTrace || fullMessage.includes(fullTrace)) details = fullMessage;
    else if (!fullTrace.includes(fullMessage)) details = `${fullMessage}\n\n${fullTrace}`;
  }

  return (
    <div className={`space-y-1 text-xs ${className}`}>
      <p className={`break-words ${summaryClassName}`}>{summary}</p>
      {details && details !== summary && (
        <details className="text-[var(--muted-foreground)]">
          <summary className="cursor-pointer">Show stack trace</summary>
          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono">{details}</pre>
        </details>
      )}
    </div>
  );
}
