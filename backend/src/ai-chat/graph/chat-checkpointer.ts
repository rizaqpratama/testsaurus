import { Logger } from '@nestjs/common';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { MemorySaver } from '@langchain/langgraph-checkpoint';
import { DataSource } from 'typeorm';

/**
 * Use the Flyway-created checkpoint tables. Never call PostgresSaver.setup() —
 * that issues CREATE TABLE and is forbidden for the locked-down app DB user.
 */
export async function createChatCheckpointer(
  dataSource: DataSource,
  connUrl: string,
  logger: Logger,
): Promise<PostgresSaver | MemorySaver> {
  try {
    const rows: Array<{ exists: boolean | string | null }> = await dataSource.query(
      `SELECT to_regclass('public.checkpoints') IS NOT NULL AS exists`,
    );
    if (!rows[0]?.exists) {
      throw new Error('public.checkpoints is missing');
    }
    logger.log('LangGraph PostgresSaver checkpointer ready');
    return PostgresSaver.fromConnString(connUrl);
  } catch (err: any) {
    logger.warn(`LangGraph checkpointer unavailable: ${err.message} — falling back to in-memory`);
    return new MemorySaver();
  }
}
