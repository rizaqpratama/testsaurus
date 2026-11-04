import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Patch, Body, Req } from '@nestjs/common';
import { IdentityPrincipal as User } from '../../public/identity.types';
import { UpdateGithubSettingsDto } from './update-github-settings.dto';
import { UpdateGithubSettingsUseCase } from './update-github-settings.use-case';

@ApiTags('Users')
@Controller()
export class UpdateGithubSettingsController {
  constructor(private readonly operation: UpdateGithubSettingsUseCase) {}

  @Patch('users/me/github-settings')
  @ApiOperation({ operationId: 'UsersController_updateGithubSettings', summary: undefined })
  updateGithubSettings(
    @Req() req: { user: User },
    @Body() dto: UpdateGithubSettingsDto,
  ) {
    return this.operation.execute({ userId: req.user.id, dto });
  }
}
