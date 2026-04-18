import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiKeyService } from '../../users/api-key.service';
import { ApiKey } from '../../users/api-key.entity';

export const API_KEY_AUTH_FLAG = 'apiKeyAuth';
export const API_KEY_REQUEST_KEY = 'apiKey';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly apiKeyService: ApiKeyService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const rawKey = req.headers['x-api-key'] as string | undefined;

    if (!rawKey) return true; // no API key — fall through to AuthGuard

    const key = await this.apiKeyService.validate(rawKey);
    if (!key) {
      throw new UnauthorizedException('Invalid API key');
    }

    // Attach auth context so downstream guards/handlers can distinguish
    // API-key auth from JWT auth.
    req.user = key.user;
    (req as any)[API_KEY_AUTH_FLAG] = true;
    (req as any)[API_KEY_REQUEST_KEY] = key;

    return true;
  }
}
