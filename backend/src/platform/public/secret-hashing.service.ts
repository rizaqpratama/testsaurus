import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class SecretHashingService {
  async hash(plain: string): Promise<string> { return bcrypt.hash(plain, 12); }
  async compare(plain: string, hash: string): Promise<boolean> { return bcrypt.compare(plain, hash); }
}
