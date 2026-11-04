import { ApiTags } from '@nestjs/swagger';
import { ApiOperation } from '@nestjs/swagger';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { ListUsersUseCase } from './list-users.use-case';

@ApiTags('Users')
@Controller()
export class ListUsersController {
  constructor(private readonly operation: ListUsersUseCase) {}

  @Get('users')
  @ApiOperation({ operationId: 'UsersController_findAll', summary: undefined })
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  findAll() {
    return this.operation.execute({});
  }
}
