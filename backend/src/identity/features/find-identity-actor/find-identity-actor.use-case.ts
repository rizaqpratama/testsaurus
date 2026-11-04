import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { IdentityActor as AuditActor } from '../../public/identity.types';

@Injectable()
export class FindIdentityActorUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  async execute(input: { userId: number }): Promise<AuditActor | null> {
    const { userId } = input;

    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) return null;
    return { id: user.id, sub: user.auth0Sub };
  }
}
