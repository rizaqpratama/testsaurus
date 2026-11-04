import { Injectable, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../../../roles/role.entity';
import { CreateRoleDto } from './create-role.dto';

@Injectable()
export class CreateRoleUseCase {
  constructor(@InjectRepository(Role) private readonly roleRepo: Repository<Role>) {}

  async execute(input: { dto: CreateRoleDto }) {
    const { dto } = input;
    const existing = await this.roleRepo.findOne({ where: { name: dto.name } });
    if (existing) throw new ConflictException(`Role with name "${dto.name}" already exists`);
    const role = this.roleRepo.create({ ...dto, isSystem: false });
    return this.roleRepo.save(role);
  }
}
