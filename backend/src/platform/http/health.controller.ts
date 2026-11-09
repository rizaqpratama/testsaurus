import { Controller, Get, SetMetadata } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IS_PUBLIC_KEY } from '../public/public-route';

/** Liveness probe: a technical endpoint, so it belongs to Platform rather than a business context. */
@ApiTags('App')
@Controller()
export class HealthController {
  // Excluded from the global api/v1 prefix in main.ts, so this stays at /health.
  @Get('health')
  @SetMetadata(IS_PUBLIC_KEY, true)
  @ApiOperation({ operationId: 'AppController_health', summary: undefined })
  health() {
    return { status: 'ok' };
  }
}
