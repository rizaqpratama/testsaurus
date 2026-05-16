import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { TestSuite } from './test-suite.entity';

@Entity('test_suite_bamboo_plans')
export class TestSuiteBambooPlan {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  suiteId: number;

  @ManyToOne(() => TestSuite, (suite) => suite.bambooPlans, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'suiteId' })
  suite: TestSuite;

  @Column()
  name: string;

  @Column()
  planKey: string;

  @Column({ nullable: true })
  planUrl: string | null;

  @Column({ nullable: true })
  buildUrl: string | null;

  @Column({ default: false })
  isDefault: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
