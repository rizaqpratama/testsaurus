import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Post, Body, Req } from '@nestjs/common';
import { AllowNewUser } from '../../public/allow-new-user.decorator';
import { JwtPayload } from '../../public/jwt-payload';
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
    @Req() req: { jwtPayload: JwtPayload },
    @Body() dto: Omit<SyncUserDto, 'sub'>,
  ) {
    return this.operation.execute({ dto: { sub: req.jwtPayload.sub, ...dto } });
  }
}
