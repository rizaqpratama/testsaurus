import { CanActivate, ExecutionContext, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';

@Injectable()
export class AutomationRepairWorkerTokenGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const configured = this.config.get<string>('AUTOMATION_REPAIR_WORKER_TOKEN');
    if (!configured || Buffer.byteLength(configured) < 32) {
      throw new ServiceUnavailableException('Automation repair worker authentication needs a token of at least 32 bytes');
    }

    const request = context.switchToHttp().getRequest();
    const supplied = request.headers['x-repair-worker-token'];
    if (typeof supplied !== 'string') throw new UnauthorizedException('Missing repair worker token');

    const expectedBytes = Buffer.from(configured);
    const suppliedBytes = Buffer.from(supplied);
    if (expectedBytes.length !== suppliedBytes.length || !timingSafeEqual(expectedBytes, suppliedBytes)) {
      throw new UnauthorizedException('Invalid repair worker token');
    }
    return true;
  }
}
