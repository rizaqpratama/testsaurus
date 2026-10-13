/** Only GitHub owner/name identities, never URLs or arbitrary Git remotes. */
export function validRepairRepository(repository: string): boolean {
  const parts = repository.split('/');
  return parts.length === 2
    && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(parts[0])
    && /^[A-Za-z0-9_.-]{1,100}$/.test(parts[1])
    && !['.', '..'].includes(parts[1]) && !parts[1].endsWith('.git');
}
