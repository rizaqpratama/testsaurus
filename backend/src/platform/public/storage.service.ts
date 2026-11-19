import { Readable } from 'stream';

/** Technical object storage capability. Bucket selection belongs to composition. */
export abstract class StorageService {
  abstract upload(buffer: Buffer, key: string, mimeType: string): Promise<void>;
  abstract delete(key: string): Promise<void>;
  abstract getPresignedUrl(key: string, expiresIn?: number): Promise<string>;
  abstract getObjectStream(key: string): Promise<{ body: Readable; contentType: string; contentLength: number }>;
  abstract getObjectBuffer(key: string): Promise<{ buffer: Buffer; contentType: string }>;
}
