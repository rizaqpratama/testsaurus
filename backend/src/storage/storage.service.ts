import { Injectable, OnModuleInit, Logger, Optional, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { STORAGE_BUCKET } from './storage.tokens';
import { Readable } from 'stream';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(
    private readonly config: ConfigService,
    @Optional() @Inject(STORAGE_BUCKET) bucketOverride?: string,
  ) {
    this.bucket = bucketOverride ?? this.config.get<string>('S3_BUCKET', 'testsaurus');
    this.client = new S3Client({
      endpoint: this.config.get<string>('S3_ENDPOINT', 'http://localhost:9000'),
      region: this.config.get<string>('S3_REGION', 'us-east-1'),
      credentials: {
        accessKeyId: this.config.get<string>('S3_ACCESS_KEY', 'rustfsadmin'),
        secretAccessKey: this.config.get<string>('S3_SECRET_KEY', 'rustfsadmin'),
      },
      forcePathStyle: true,
    });
  }

  async onModuleInit() {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (headErr: any) {
      // AccessDenied means the bucket exists but credentials can't verify it — that's fine
      const code = headErr?.name ?? headErr?.Code ?? '';
      if (code === 'AccessDenied' || code === '403') {
        this.logger.warn(
          `Bucket "${this.bucket}" exists but credentials lack HeadBucket permission — continuing`,
        );
        return;
      }
      // Otherwise the bucket probably doesn't exist — try to create it
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
        this.logger.log(`Bucket "${this.bucket}" created`);
      } catch (err: any) {
        const errCode = err?.name ?? err?.Code ?? '';
        if (errCode !== 'BucketAlreadyOwnedByYou' && errCode !== 'BucketAlreadyExists') {
          this.logger.error(`Failed to create bucket "${this.bucket}"`, err);
        }
      }
    }
  }

  async upload(buffer: Buffer, key: string, mimeType: string): Promise<void> {
    this.logger.log(
      `Uploading object bucket="${this.bucket}" key="${key}" size=${buffer.length} mimeType="${mimeType}"`,
    );
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: mimeType,
      }),
    );
    this.logger.log(`Uploaded object bucket="${this.bucket}" key="${key}"`);
  }

  async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  async getPresignedUrl(key: string, expiresIn = 3600): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn },
    );
  }

  async getObjectStream(key: string): Promise<{ body: Readable; contentType: string; contentLength: number }> {
    this.logger.log(`Fetching object stream bucket="${this.bucket}" key="${key}"`);
    try {
      const response = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      this.logger.log(
        `Fetched object stream bucket="${this.bucket}" key="${key}" contentLength=${response.ContentLength ?? 0} contentType="${response.ContentType ?? 'application/octet-stream'}"`,
      );
      return {
        body: response.Body as Readable,
        contentType: response.ContentType ?? 'application/octet-stream',
        contentLength: response.ContentLength ?? 0,
      };
    } catch (error: any) {
      const code = error?.name ?? error?.Code ?? 'unknown';
      this.logger.error(
        `Failed to fetch object stream bucket="${this.bucket}" key="${key}" code="${code}"`,
        error?.stack,
      );
      throw error;
    }
  }

  async getObjectBuffer(key: string, maxBytes = Number.POSITIVE_INFINITY): Promise<{ buffer: Buffer; contentType: string }> {
    const { body, contentType, contentLength } = await this.getObjectStream(key);
    if (contentLength > maxBytes) {
      body.destroy();
      throw new Error('Stored object exceeds the allowed size');
    }
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of body) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buffer.length;
      if (total > maxBytes) {
        body.destroy();
        throw new Error('Stored object exceeds the allowed size');
      }
      chunks.push(buffer);
    }
    return { buffer: Buffer.concat(chunks), contentType };
  }
}
