import type { TestRunIngestDiagnostics } from '@/types';
import { AlertTriangle } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

export default function IngestDiagnostics({ diagnostics }: { diagnostics?: TestRunIngestDiagnostics | null }) {
  if (!diagnostics || (!diagnostics.driftedRefs.length && !diagnostics.unattributedResults.length)) return null;
  const { driftedRefs, unattributedResults } = diagnostics;
  const failures = unattributedResults.filter((result) => result.status === 'failed' || result.status === 'error').length;
  return (
    <Alert variant={unattributedResults.length ? 'destructive' : 'default'}>
      <AlertTriangle aria-hidden="true" />
      <AlertTitle>Automation report drift</AlertTitle>
      <AlertDescription>
        <p>{unattributedResults.length
          ? `${unattributedResults.length} reported result(s) could not be attributed to a selected test case. ${failures} failed or errored.`
          : 'An automation row result was attributed to a plain test case because its reference was unambiguous.'}
          {' '}Compare the automation tags with the selected test case references before rerunning.
        </p>
        <details>
          <summary className="cursor-pointer">Show reference details</summary>
          <ul className="mt-2 flex list-disc flex-col gap-1 break-words pl-4">
            {driftedRefs.map((ref) => <li key={ref}>{ref}</li>)}
            {unattributedResults.map((result, index) => (
              <li key={index}>{result.tcRefId ?? result.title ?? 'Unidentified result'}: {result.status} ({result.reason})</li>
            ))}
          </ul>
        </details>
      </AlertDescription>
    </Alert>
  );
}
