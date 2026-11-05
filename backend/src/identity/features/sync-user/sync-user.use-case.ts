import { Injectable, Inject } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../domain/user.entity';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { SyncUserDto } from './sync-user.dto';

@Injectable()
export class SyncUserUseCase {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async execute(input: { dto: SyncUserDto }): Promise<User> {
    const { dto } = input;

    let user = await this.userRepo.findOne({ where: { auth0Sub: dto.sub } });

    if (!user) {
      const total = await this.userRepo.count();
      user = this.userRepo.create({
        auth0Sub: dto.sub,
        email: dto.email,
        name: dto.name,
        picture: dto.picture ?? null,
        isSuperAdmin: total === 0,
      });
    } else {
      user.email = dto.email;
      user.name = dto.name;
      if (dto.picture) user.picture = dto.picture;
    }

    const saved = await this.userRepo.save(user);
    await this.cache.del(`user:sub:${saved.auth0Sub}`);
    return saved;
  }
}
