import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';

@Injectable()
export class ListUsersUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  async execute(input: Record<string, never>): Promise<User[]> {
    
    return this.userRepo.find({ order: { createdAt: 'ASC' } });
  }
}
