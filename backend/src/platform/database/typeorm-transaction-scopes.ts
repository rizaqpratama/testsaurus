import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DataSource, EntityManager, QueryRunner } from 'typeorm';
import { DatabaseTransactionScope, DatabaseTransactionScopes } from '../public/database-transaction-scopes';

type ActiveScope = { scope: DatabaseTransactionScope; runner: QueryRunner; active: boolean };

/**
 * Captures the existing coordinator transaction without changing unscoped persistence.
 * Owner adapters opt in with an opaque scope. Their existing local repositories then
 * borrow its runner; only the original coordinator can commit, roll back or release it.
 */
@Injectable()
export class TypeOrmTransactionScopes implements DatabaseTransactionScopes, OnModuleInit, OnModuleDestroy {
  private readonly coordinators = new AsyncLocalStorage<ActiveScope>();
  private readonly participants = new AsyncLocalStorage<ActiveScope | undefined>();
  private readonly active = new WeakMap<DatabaseTransactionScope, ActiveScope>();
  private readonly leases = new WeakMap<QueryRunner, QueryRunner>();
  private originalTransaction?: DataSource['transaction'];
  private originalCreateRunner?: DataSource['createQueryRunner'];
  private transactionHook?: DataSource['transaction'];
  private runnerHook?: DataSource['createQueryRunner'];

  constructor(private readonly dataSource: DataSource) {}

  onModuleInit(): void {
    // Lightweight composition fixtures do not provide a database/transaction driver.
    if (this.transactionHook || typeof this.dataSource.transaction !== 'function' || typeof this.dataSource.createQueryRunner !== 'function') return;
    this.originalTransaction = this.dataSource.transaction;
    this.originalCreateRunner = this.dataSource.createQueryRunner;
    const originalTransaction = this.originalTransaction.bind(this.dataSource);
    const originalCreateRunner = this.originalCreateRunner.bind(this.dataSource);
    this.runnerHook = (mode) => {
      const context = this.participants.getStore();
      if (!context) return originalCreateRunner(mode);
      this.assertActive(context.scope);
      return this.borrow(context.runner);
    };
    this.transactionHook = (async (isolationOrOperation: any, operation?: any) => {
      if (this.participants.getStore()) throw new Error('A transaction participant must reuse its scope, not open or commit another transaction');
      const callback = typeof isolationOrOperation === 'function' ? isolationOrOperation : operation;
      if (typeof callback !== 'function') return originalTransaction(isolationOrOperation, operation);
      const capture = async (manager: EntityManager) => {
        if (!manager.queryRunner) throw new Error('Coordinating transaction has no query runner');
        const scope = Object.freeze({}) as DatabaseTransactionScope;
        const context = { scope, runner: manager.queryRunner, active: true };
        this.active.set(scope, context);
        try { return await this.coordinators.run(context, () => callback(manager)); }
        finally { context.active = false; this.active.delete(scope); }
      };
      return typeof isolationOrOperation === 'function' ? originalTransaction(capture) : originalTransaction(isolationOrOperation, capture);
    }) as DataSource['transaction'];
    this.dataSource.createQueryRunner = this.runnerHook;
    this.dataSource.transaction = this.transactionHook;
  }

  current(): DatabaseTransactionScope | undefined {
    const context = this.coordinators.getStore();
    return context?.active ? context.scope : undefined;
  }

  async within<T>(scope: DatabaseTransactionScope | undefined, operation: () => Promise<T>): Promise<T> {
    // An explicitly unscoped call stays independent, even if its caller is a participant.
    if (!scope) return this.participants.run(undefined, operation);
    const context = this.assertActive(scope);
    if (this.coordinators.getStore() !== context) throw new Error('Transaction scope belongs to another coordinating operation');
    return this.participants.run(context, operation);
  }

  private assertActive(scope: DatabaseTransactionScope): ActiveScope {
    const context = this.active.get(scope);
    if (!context?.active || context.runner.isReleased) throw new Error('Transaction scope is not active');
    return context;
  }

  private borrow(runner: QueryRunner): QueryRunner {
    const existing = this.leases.get(runner);
    if (existing) return existing;
    const lease = new Proxy(runner, {
      get(target, property) {
        if (property === 'release') return async () => {};
        if (['startTransaction', 'commitTransaction', 'rollbackTransaction'].includes(String(property))) {
          return async () => { throw new Error('Only the coordinating operation controls this transaction'); };
        }
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    this.leases.set(runner, lease);
    return lease;
  }

  onModuleDestroy(): void {
    if (this.dataSource.transaction === this.transactionHook && this.originalTransaction) this.dataSource.transaction = this.originalTransaction;
    if (this.dataSource.createQueryRunner === this.runnerHook && this.originalCreateRunner) this.dataSource.createQueryRunner = this.originalCreateRunner;
  }
}
