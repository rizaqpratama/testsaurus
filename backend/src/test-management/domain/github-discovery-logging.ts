import { Logger } from '@nestjs/common';

/** Preserve the GitHub discovery request, result count and failure log format. */
export async function logGithubDiscovery<T>(
  logger: Pick<Logger, 'log' | 'error'>,
  context: string,
  resultLabel: string,
  discover: () => Promise<T[]>,
): Promise<T[]> {
  logger.log(context);
  try {
    const rows = await discover();
    logger.log(`${context} returned ${rows.length} ${resultLabel}`);
    return rows;
  } catch (error) {
    logger.error(`${context} failed — ${error instanceof Error ? error.message : String(error)}`);
    throw error;
  }
}
