import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';

@Injectable()
export class UpdateSuperAdminUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  async execute(input: { id: number; isSuperAdmin: boolean }): Promise<User> {
    const { id, isSuperAdmin } = input;

    const user = await this.userRepo.findOne({ where: { id } });
    if (!user) throw new NotFoundException(`User #${id} not found`);
    user.isSuperAdmin = isSuperAdmin;
    return this.userRepo.save(user);
  }
}
