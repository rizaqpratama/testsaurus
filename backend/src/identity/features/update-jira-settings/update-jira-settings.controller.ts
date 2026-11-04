import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Patch, Body, Req } from '@nestjs/common';
import { IdentityPrincipal as User } from '../../public/identity.types';
import { UpdateJiraSettingsDto } from './update-jira-settings.dto';
import { UpdateJiraSettingsUseCase } from './update-jira-settings.use-case';

@ApiTags('Users')
@Controller()
export class UpdateJiraSettingsController {
  constructor(private readonly operation: UpdateJiraSettingsUseCase) {}

  @Patch('users/me/jira-settings')
  @ApiOperation({ operationId: 'UsersController_updateJiraSettings', summary: undefined })
  updateJiraSettings(
    @Req() req: { user: User },
    @Body() dto: UpdateJiraSettingsDto,
  ) {
    return this.operation.execute({ userId: req.user.id, dto });
  }
}
