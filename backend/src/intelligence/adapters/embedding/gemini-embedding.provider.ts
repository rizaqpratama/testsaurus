import { GoogleGenAI } from '@google/genai';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ModelCredentialsFacade } from '../../../identity/public/model-credentials.facade';
import { EmbeddingProvider } from '../../domain/embedding/embedding-provider.interface';

@Injectable()
export class GeminiEmbeddingProvider implements EmbeddingProvider, OnModuleInit {
  private readonly logger = new Logger(GeminiEmbeddingProvider.name);
  private readonly MODEL = 'gemini-embedding-001';
  private readonly DIMENSIONS = 768;
  private genAI: GoogleGenAI | null = null;

  constructor(private readonly credentials: ModelCredentialsFacade) {}

  onModuleInit(): void {
    const apiKey = this.credentials.optionalSystemKey('gemini');
    if (!apiKey) {
      this.logger.warn('GOOGLE_API_KEY not set — Gemini embedding provider inactive');
      return;
    }
    this.genAI = new GoogleGenAI({
      apiKey,
      ...(process.env.E2E_LLM_FIXTURE === 'true' && apiKey === 'e2e-fixture-key'
        ? { httpOptions: { baseUrl: 'http://fake-llm:3904' } }
        : {}),
    });
  }

  get isReady(): boolean {
    return this.genAI !== null;
  }

  async embed(
    text: string,
    taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY' = 'RETRIEVAL_DOCUMENT',
  ): Promise<number[] | null> {
    if (!this.genAI) return null;
    try {
      const response = await this.genAI.models.embedContent({
        model: this.MODEL,
        contents: text,
        config: { outputDimensionality: this.DIMENSIONS, taskType },
      });
      return response.embeddings[0].values ?? null;
    } catch (err: any) {
      this.logger.error(`Gemini embedding error: ${err.message}`);
      return null;
    }
  }
}
