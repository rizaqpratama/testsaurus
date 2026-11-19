import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetServerCapabilitiesUseCase } from './get-server-capabilities.use-case';

@ApiTags('App')
@Controller()
export class GetServerCapabilitiesController {
  constructor(private readonly operation: GetServerCapabilitiesUseCase) {}

  @Get('capabilities')
  @ApiOperation({ operationId: 'AppController_capabilities', summary: undefined })
  capabilities() {
    return this.operation.execute();
  }
}
