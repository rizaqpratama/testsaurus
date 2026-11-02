import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MemorySaver } from '@langchain/langgraph-checkpoint';
import { createChatCheckpointer } from './chat-checkpointer';

describe('createChatCheckpointer', () => {
  const logger = { log: vi.fn(), warn: vi.fn() } as unknown as Logger;

  it('uses PostgresSaver when checkpoint tables exist and never calls setup()', async () => {
    const query = vi.fn().mockResolvedValue([{ exists: true }]);
    const saver = await createChatCheckpointer(
      { query } as unknown as DataSource,
      'postgresql://u:p@localhost:5432/db',
      logger,
    );
    expect(saver).not.toBeInstanceOf(MemorySaver);
    expect(query).toHaveBeenCalledTimes(1);
    expect(String(query.mock.calls[0][0])).toContain('checkpoints');
  });

  it('falls back to MemorySaver when the table is missing', async () => {
    const query = vi.fn().mockResolvedValue([{ exists: false }]);
    const saver = await createChatCheckpointer(
      { query } as unknown as DataSource,
      'postgresql://u:p@localhost:5432/db',
      logger,
    );
    expect(saver).toBeInstanceOf(MemorySaver);
    expect(logger.warn).toHaveBeenCalled();
  });
});
