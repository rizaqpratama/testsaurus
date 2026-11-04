import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Patch, Body, Req } from '@nestjs/common';
import { IdentityPrincipal as User } from '../../public/identity.types';
import { UpdateConfluenceSettingsDto } from './update-confluence-settings.dto';
import { UpdateConfluenceSettingsUseCase } from './update-confluence-settings.use-case';

@ApiTags('Users')
@Controller()
export class UpdateConfluenceSettingsController {
  constructor(private readonly operation: UpdateConfluenceSettingsUseCase) {}

  @Patch('users/me/confluence-settings')
  @ApiOperation({ operationId: 'UsersController_updateConfluenceSettings', summary: undefined })
  updateConfluenceSettings(
    @Req() req: { user: User },
    @Body() dto: UpdateConfluenceSettingsDto,
  ) {
    return this.operation.execute({ userId: req.user.id, dto });
  }
}
