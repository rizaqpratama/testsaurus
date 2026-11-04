import { Controller, Patch, Param, Body, ParseIntPipe, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../../common/guards/super-admin.guard';
import { ApiExcludeController } from '@nestjs/swagger';
import { UpdateRoleUseCase } from './update-role.use-case';
import { UpdateRoleDto } from './update-role.dto';

@ApiExcludeController()
@Controller('roles')
@UseGuards(SuperAdminGuard)
export class UpdateRoleController {
  constructor(private readonly operation: UpdateRoleUseCase) {}

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateRoleDto) {
    return this.operation.execute({ id, dto });
  }

}
