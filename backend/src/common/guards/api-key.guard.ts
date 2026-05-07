import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiKeyService } from '../../users/api-key.service';
import { ApiKey } from '../../users/api-key.entity';

export const API_KEY_AUTH_FLAG = 'apiKeyAuth';
export const API_KEY_REQUEST_KEY = 'apiKey';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly logger = new Logger(ApiKeyGuard.name);

  constructor(private readonly apiKeyService: ApiKeyService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const rawHeader = req.headers['x-api-key'] as string | string[] | undefined;
    const rawKey = this.normalizeApiKeyHeader(rawHeader);

    if (!rawKey) {
      this.logger.debug('No x-api-key header, falling through to JWT auth');
      return true; // no API key — fall through to AuthGuard
    }

    const key = await this.apiKeyService.validate(rawKey);
    if (!key) {
      this.logger.warn('API key validation failed');
      throw new UnauthorizedException('Invalid API key');
    }

    this.logger.debug(`API key validated (keyId=${key.id}, userId=${key.userId})`);

    // Attach auth context so downstream guards/handlers can distinguish
    // API-key auth from JWT auth.
    req.user = key.user;
    (req as any)[API_KEY_AUTH_FLAG] = true;
    (req as any)[API_KEY_REQUEST_KEY] = key;

    return true;
  }

  private normalizeApiKeyHeader(
    rawHeader: string | string[] | undefined,
  ): string | undefined {
    if (rawHeader === undefined) return undefined;

    if (Array.isArray(rawHeader)) {
      const first = rawHeader.find((v) => typeof v === 'string' && v.trim().length > 0)?.trim();
      if (first) {
        this.logger.warn(
          `Received multiple x-api-key header values; using first non-empty value (count=${rawHeader.length})`,
        );
      }
      return first;
    }

    if (typeof rawHeader === 'string') {
      const trimmed = rawHeader.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }

    return undefined;
  }
}
