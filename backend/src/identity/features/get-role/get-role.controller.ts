import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../../common/guards/super-admin.guard';
import { ApiExcludeController } from '@nestjs/swagger';
import { GetRoleUseCase } from './get-role.use-case';

@ApiExcludeController()
@Controller('roles')
@UseGuards(SuperAdminGuard)
export class GetRoleController {
  constructor(private readonly operation: GetRoleUseCase) {}

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }

}
