import { Controller, Delete, Param, ParseIntPipe, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { SuperAdminGuard } from '../../../common/guards/super-admin.guard';
import { ApiExcludeController } from '@nestjs/swagger';
import { DeleteRoleUseCase } from './delete-role.use-case';

@ApiExcludeController()
@Controller('roles')
@UseGuards(SuperAdminGuard)
export class DeleteRoleController {
  constructor(private readonly operation: DeleteRoleUseCase) {}

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
