import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Get, Req } from '@nestjs/common';
import { IdentityPrincipal as User } from '../../public/identity.types';
import { GetEffectiveScopesUseCase } from './get-effective-scopes.use-case';

@ApiTags('Users')
@Controller()
export class GetEffectiveScopesController {
  constructor(private readonly operation: GetEffectiveScopesUseCase) {}

  @Get('users/me/scopes')
  @ApiOperation({ operationId: 'UsersController_getMyScopes', summary: undefined })
  async getMyScopes(@Req() req: { user: User }): Promise<string[]> {
    const scopes = await this.operation.execute({ userId: req.user.id });
    return [...scopes];
  }
}
