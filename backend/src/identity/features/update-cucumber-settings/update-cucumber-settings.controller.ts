import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Patch, Body, Req } from '@nestjs/common';
import { IdentityPrincipal as User } from '../../public/identity.types';
import { UpdateCucumberSettingsDto } from './update-cucumber-settings.dto';
import { UpdateCucumberSettingsUseCase } from './update-cucumber-settings.use-case';

@ApiTags('Users')
@Controller()
export class UpdateCucumberSettingsController {
  constructor(private readonly operation: UpdateCucumberSettingsUseCase) {}

  @Patch('users/me/cucumber-settings')
  @ApiOperation({ operationId: 'UsersController_updateCucumberSettings', summary: undefined })
  updateCucumberSettings(
    @Req() req: { user: User },
    @Body() dto: UpdateCucumberSettingsDto,
  ) {
    return this.operation.execute({ userId: req.user.id, dto });
  }
}
