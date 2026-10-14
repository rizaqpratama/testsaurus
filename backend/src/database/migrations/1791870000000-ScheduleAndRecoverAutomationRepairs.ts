import { MigrationInterface, QueryRunner } from 'typeorm';

export class ScheduleAndRecoverAutomationRepairs1791870000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE automation_repair_jobs ADD "recoveryCount" integer NOT NULL DEFAULT 0`);
    await runner.query(`ALTER TABLE automation_repair_settings
      ADD "queueMode" varchar(16) NOT NULL DEFAULT 'manual',
      ADD "dailyTime" varchar(5) NOT NULL DEFAULT '02:00',
      ADD "timeZone" varchar(100) NOT NULL DEFAULT 'UTC',
      ADD "scheduledByUserId" integer,
      ADD "nextScheduledAt" timestamp,
      ADD "lastScheduledAt" timestamp,
      ADD "scheduleError" text`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE automation_repair_settings DROP "queueMode", DROP "dailyTime", DROP "timeZone", DROP "scheduledByUserId", DROP "nextScheduledAt", DROP "lastScheduledAt", DROP "scheduleError"`);
    await runner.query(`ALTER TABLE automation_repair_jobs DROP "recoveryCount"`);
  }
}
