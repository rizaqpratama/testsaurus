import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    // Key on Auth0 user sub (set by JwtStrategy.validate via Passport).
    // All AI endpoints are already protected by JwtAuthGuard, so req.user.sub
    // is always present when this guard runs.
    return req.user?.sub ?? req.ip;
  }
}
