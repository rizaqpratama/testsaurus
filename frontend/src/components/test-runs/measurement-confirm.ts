export function measurementConfirmCopy(include: boolean, runName?: string) {
  const subject = runName ? `${runName}` : 'This automated run';
  return {
    title: include ? 'Include this run in measurement?' : 'Remove this run from measurement?',
    description: include
      ? `${subject} will count toward project measurement. The dashboard recalculates daily at 00:10 UTC.`
      : `${subject} will stop counting toward project measurement. The dashboard recalculates daily at 00:10 UTC.`,
    confirmLabel: include ? 'Include' : 'Remove',
    confirmVariant: (include ? 'default' : 'destructive') as 'default' | 'destructive',
  };
}
