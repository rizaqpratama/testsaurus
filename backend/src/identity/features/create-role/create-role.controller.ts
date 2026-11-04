import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../../common/guards/super-admin.guard';
import { ApiExcludeController } from '@nestjs/swagger';
import { CreateRoleUseCase } from './create-role.use-case';
import { CreateRoleDto } from './create-role.dto';

@ApiExcludeController()
@Controller('roles')
@UseGuards(SuperAdminGuard)
export class CreateRoleController {
  constructor(private readonly operation: CreateRoleUseCase) {}

  @Post()
  create(@Body() dto: CreateRoleDto) {
    return this.operation.execute({ dto });
  }

}
