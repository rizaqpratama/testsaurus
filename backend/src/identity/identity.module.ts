import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Role } from '../roles/role.entity';
import { SeedRolesService } from './domain/seed-roles.service';
import { ListRolesUseCase } from './features/list-roles/list-roles.use-case';
import { ListRolesController } from './features/list-roles/list-roles.controller';
import { GetRoleUseCase } from './features/get-role/get-role.use-case';
import { GetRoleController } from './features/get-role/get-role.controller';
import { GetRolesByIdsUseCase } from './features/get-roles-by-ids/get-roles-by-ids.use-case';
import { CreateRoleUseCase } from './features/create-role/create-role.use-case';
import { CreateRoleController } from './features/create-role/create-role.controller';
import { UpdateRoleUseCase } from './features/update-role/update-role.use-case';
import { UpdateRoleController } from './features/update-role/update-role.controller';
import { DeleteRoleUseCase } from './features/delete-role/delete-role.use-case';
import { DeleteRoleController } from './features/delete-role/delete-role.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Role])],
  controllers: [ListRolesController, GetRoleController, CreateRoleController, UpdateRoleController, DeleteRoleController],
  providers: [SeedRolesService, ListRolesUseCase, GetRoleUseCase, GetRolesByIdsUseCase, CreateRoleUseCase, UpdateRoleUseCase, DeleteRoleUseCase],
})
export class IdentityModule {}
