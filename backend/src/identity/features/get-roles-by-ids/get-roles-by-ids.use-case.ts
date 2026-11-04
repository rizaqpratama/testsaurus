import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../../../roles/role.entity';

@Injectable()
export class GetRolesByIdsUseCase {
  constructor(@InjectRepository(Role) private readonly roleRepo: Repository<Role>) {}

  async execute(input: { ids: number[] }) {
    const { ids } = input;
    if (ids.length === 0) return [];
    return this.roleRepo.findByIds(ids);
  }
}
