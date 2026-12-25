import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Post, Body, Req, UnauthorizedException } from '@nestjs/common';
import { AllowNewUser } from '../../public/allow-new-user.decorator';
import { JwtPayload, verifiedEmail } from '../../public/jwt-payload';
import { SyncUserDto } from './sync-user.dto';
import { SyncUserUseCase } from './sync-user.use-case';

@ApiTags('Users')
@Controller()
export class SyncUserController {
  constructor(private readonly operation: SyncUserUseCase) {}

  @Post('users/sync')
  @ApiOperation({ operationId: 'UsersController_syncUser', summary: undefined })
  @AllowNewUser()
  syncUser(
    @Req() req: { jwtPayload?: JwtPayload },
    // Must stay a class type: ValidationPipe skips `Omit<>` and friends, which
    // would pass unknown body fields straight through.
    @Body() dto: SyncUserDto,
  ) {
    // API-key requests carry no token, so there is no identity to sync.
    const payload = req.jwtPayload;
    if (!payload) throw new UnauthorizedException('Sign in to sync a user');
    return this.operation.execute({
      dto: { sub: payload.sub, email: verifiedEmail(payload), name: dto.name, picture: dto.picture },
    });
  }
}
