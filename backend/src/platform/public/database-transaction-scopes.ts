declare const transactionScopeBrand: unique symbol;

/** Opaque, in-process participation token. It is never an HTTP DTO or a persistence handle. */
export interface DatabaseTransactionScope { readonly [transactionScopeBrand]: true; }
export const DATABASE_TRANSACTION_SCOPES: unique symbol = Symbol('DatabaseTransactionScopes');

export interface DatabaseTransactionScopes {
  /** Available only inside an existing application DataSource.transaction callback. */
  current(): DatabaseTransactionScope | undefined;
  /** Bind owner-side persistence work to that transaction; no manager, repository or SQL is passed. */
  within<T>(scope: DatabaseTransactionScope | undefined, operation: () => Promise<T>): Promise<T>;
}
