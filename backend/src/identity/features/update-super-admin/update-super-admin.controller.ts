import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Patch, Body, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { UpdateSuperAdminUseCase } from './update-super-admin.use-case';

@ApiTags('Users')
@Controller()
export class UpdateSuperAdminController {
  constructor(private readonly operation: UpdateSuperAdminUseCase) {}

  @Patch('users/:id/super-admin')
  @ApiOperation({ operationId: 'UsersController_updateSuperAdmin', summary: undefined })
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  updateSuperAdmin(
    @Param('id', ParseIntPipe) id: number,
    @Body('isSuperAdmin') isSuperAdmin: boolean,
  ) {
    return this.operation.execute({ id, isSuperAdmin });
  }
}
