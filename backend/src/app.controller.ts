import { Controller, Get } from '@nestjs/common';
import { SkipAuth } from './common/decorators/skip-auth.decorator';

@Controller('health')
export class AppController {
  @Get()
  @SkipAuth()
  health() {
    return { status: 'ok' };
  }
}
