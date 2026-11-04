import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../../../roles/role.entity';

@Injectable()
export class DeleteRoleUseCase {
  constructor(@InjectRepository(Role) private readonly roleRepo: Repository<Role>) {}

  async execute(input: { id: number }) {
    const { id } = input;
    const role = await this.roleRepo.findOne({ where: { id } });
    if (!role) throw new NotFoundException(`Role #${id} not found`);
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
