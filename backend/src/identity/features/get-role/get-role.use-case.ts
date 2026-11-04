import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../../../roles/role.entity';

@Injectable()
export class GetRoleUseCase {
  constructor(@InjectRepository(Role) private readonly roleRepo: Repository<Role>) {}

  async execute(input: { id: number }) {
    const { id } = input;
    const role = await this.roleRepo.findOne({ where: { id } });
    if (!role) throw new NotFoundException(`Role #${id} not found`);
    return role;
  }
}
