import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../../../roles/role.entity';
import { UpdateRoleDto } from './update-role.dto';

@Injectable()
export class UpdateRoleUseCase {
  constructor(@InjectRepository(Role) private readonly roleRepo: Repository<Role>) {}

  async execute(input: { id: number; dto: UpdateRoleDto }) {
    const { id, dto } = input;
    const role = await this.roleRepo.findOne({ where: { id } });
    if (!role) throw new NotFoundException(`Role #${id} not found`);
    if (role.isSystem) throw new BadRequestException('Cannot edit a built-in role');
    if (dto.name && dto.name !== role.name) {
      const existing = await this.roleRepo.findOne({ where: { name: dto.name } });
      if (existing) throw new ConflictException(`Role with name "${dto.name}" already exists`);
    }
    Object.assign(role, dto);
    return this.roleRepo.save(role);
  }
}
