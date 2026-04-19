export interface EmbeddingProvider {
  embed(
    text: string,
    taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY',
  ): Promise<number[] | null>;
}

export const EMBEDDING_PROVIDER = Symbol('EMBEDDING_PROVIDER');
