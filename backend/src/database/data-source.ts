import { DataSource } from 'typeorm';
import { createDatabaseOptions } from './database.config';

export const AppDataSource = new DataSource(
  createDatabaseOptions({
    host: process.env.DB_HOST ?? 'localhost',
    port: parseInt(process.env.DB_PORT ?? '5432', 10),
    username: process.env.DB_USERNAME ?? 'testsaurus_dev',
    password: process.env.DB_PASSWORD ?? 'testsaurus_dev',
    database: process.env.DB_NAME ?? 'testsaurus',
  }),
);
