import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from './role.entity';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { ALL_SCOPES, Scope } from '../common/scopes';

@Injectable()
export class RolesService implements OnModuleInit {
  constructor(
    @InjectRepository(Role)
    private readonly roleRepo: Repository<Role>,
  ) {}

  private readonly DEFAULTS: Array<{
    name: string;
    description: string;
    scopes: Scope[];
    isSystem: boolean;
  }> = [
    {
      name: 'Member',
      description: 'Full access to create, edit, and delete project content',
      scopes: ALL_SCOPES.filter(scope => scope !== Scope.MANAGE_PROJECT_DASHBOARDS),
      isSystem: true,
    },
    {
      name: 'Dashboard Admin',
      description: 'Maintains the shared project dashboard; assign alongside a content role',
      scopes: [Scope.MANAGE_PROJECT_DASHBOARDS],
      isSystem: true,
    },
    {
      name: 'Tester',
      description: 'Can view content and execute test runs',
      scopes: [
        Scope.READ_TEST_CASES,
        Scope.READ_FOLDERS,
        Scope.READ_TEST_RUNS,
        Scope.EXECUTE_TEST_RUNS,
        Scope.READ_TAGS,
        Scope.READ_EMBEDDED_SCENARIOS,
      ],
      isSystem: true,
    },
  ];

  async onModuleInit() {
    for (const def of this.DEFAULTS) {
      const existing = await this.roleRepo.findOne({ where: { name: def.name } });
      if (!existing) {
        await this.roleRepo.save(this.roleRepo.create(def));
      }
    }
  }

  async findAll(): Promise<Role[]> {
    return this.roleRepo.find({ order: { createdAt: 'ASC' } });
  }

  async findOne(id: number): Promise<Role> {
    const role = await this.roleRepo.findOne({ where: { id } });
    if (!role) throw new NotFoundException(`Role #${id} not found`);
    return role;
  }

  async findByIds(ids: number[]): Promise<Role[]> {
    if (ids.length === 0) return [];
    return this.roleRepo.findByIds(ids);
  }

  async create(dto: CreateRoleDto): Promise<Role> {
    const existing = await this.roleRepo.findOne({ where: { name: dto.name } });
    if (existing) throw new ConflictException(`Role with name "${dto.name}" already exists`);
    const role = this.roleRepo.create({ ...dto, isSystem: false });
    return this.roleRepo.save(role);
  }

  async update(id: number, dto: UpdateRoleDto): Promise<Role> {
    const role = await this.findOne(id);
    if (role.isSystem) throw new BadRequestException('Cannot edit a built-in role');
    if (dto.name && dto.name !== role.name) {
      const existing = await this.roleRepo.findOne({ where: { name: dto.name } });
      if (existing) throw new ConflictException(`Role with name "${dto.name}" already exists`);
    }
    Object.assign(role, dto);
    return this.roleRepo.save(role);
  }

  async remove(id: number): Promise<void> {
    const role = await this.findOne(id);
    if (role.isSystem) throw new BadRequestException('Cannot delete a built-in role');
    try {
      await this.roleRepo.remove(role);
    } catch (err: any) {
      if (err?.code === '23503') {
        throw new ConflictException('Role is assigned to one or more project members and cannot be deleted');
      }
      throw err;
    }
  }
}
