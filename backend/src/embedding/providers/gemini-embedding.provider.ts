import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI } from '@google/genai';
import { EmbeddingProvider } from '../embedding-provider.interface';

@Injectable()
export class GeminiEmbeddingProvider implements EmbeddingProvider, OnModuleInit {
  private readonly logger = new Logger(GeminiEmbeddingProvider.name);
  private readonly MODEL = 'gemini-embedding-001';
  private readonly DIMENSIONS = 768;
  private genAI: GoogleGenAI | null = null;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    const apiKey = this.config.get<string>('GOOGLE_API_KEY');
    if (!apiKey) {
      this.logger.warn('GOOGLE_API_KEY not set — Gemini embedding provider inactive');
      return;
    }
    this.genAI = new GoogleGenAI({ apiKey });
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
