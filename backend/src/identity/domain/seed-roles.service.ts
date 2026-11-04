import {
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../../roles/role.entity';
import { ALL_SCOPES, Scope } from '../../common/scopes';

@Injectable()
export class SeedRolesService implements OnModuleInit {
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

}
