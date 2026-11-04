import { Controller, Get, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../../common/guards/super-admin.guard';
import { ApiExcludeController } from '@nestjs/swagger';
import { ListRolesUseCase } from './list-roles.use-case';

@ApiExcludeController()
@Controller('roles')
@UseGuards(SuperAdminGuard)
export class ListRolesController {
  constructor(private readonly operation: ListRolesUseCase) {}

  @Get()
  findAll() {
    return this.operation.execute({});
  }

}
