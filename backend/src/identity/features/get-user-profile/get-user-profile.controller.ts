import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Get, Req } from '@nestjs/common';
import { IdentityPrincipal as User } from '../../public/identity.types';
import { GetUserProfileUseCase } from './get-user-profile.use-case';

@ApiTags('Users')
@Controller()
export class GetUserProfileController {
  constructor(private readonly operation: GetUserProfileUseCase) {}

  @Get('users/me')
  @ApiOperation({ operationId: 'UsersController_getMe', summary: undefined })
  getMe(@Req() req: { user: User }) {
    return this.operation.execute({ userId: req.user.id });
  }
}
