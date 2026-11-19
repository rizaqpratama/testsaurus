import { Injectable, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';

@Injectable()
export class FindUserBySubUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async execute(input: { sub: string }): Promise<User | null> {
    const { sub } = input;

    const cacheKey = `user:sub:${sub}`;
    const hit = await this.cache.get<User>(cacheKey);
    if (hit) return hit;
    const user = await this.userRepo.findOne({ where: { auth0Sub: sub } });
    if (user) await this.cache.set(cacheKey, user, 300_000);
    return user;
  }
}
