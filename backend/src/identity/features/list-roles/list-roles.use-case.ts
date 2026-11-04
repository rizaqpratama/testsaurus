import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from '../../../roles/role.entity';

@Injectable()
export class ListRolesUseCase {
  constructor(@InjectRepository(Role) private readonly roleRepo: Repository<Role>) {}

  async execute(input: Record<string, never>) {
    
    return this.roleRepo.find({ order: { createdAt: 'ASC' } });
  }
}
