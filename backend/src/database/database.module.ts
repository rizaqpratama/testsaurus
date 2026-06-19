import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { QueryLogger } from './query.logger';
import { createDatabaseOptions } from './database.config';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => {
        const isProduction = config.get('NODE_ENV') === 'production';
        return {
          ...createDatabaseOptions({
            host: config.get('DB_HOST', 'localhost'),
            port: config.get<number>('DB_PORT', 5432),
            username: config.get('DB_USERNAME', 'testsaurus_dev'),
            password: config.get('DB_PASSWORD', 'testsaurus_dev'),
            database: config.get('DB_NAME', 'testsaurus'),
          }),
          logger: !isProduction && config.get('DB_QUERY_LOG') === 'true' ? new QueryLogger() : undefined,
        };
      },
      inject: [ConfigService],
    }),
  ],
})
export class DatabaseModule {}
