/** A failed background task may still publish the work it completed. */
export class PartialTaskFailureError<T extends object = Record<string, unknown>> extends Error {
  constructor(message: string, readonly result: T) {
    super(message);
    this.name = 'PartialTaskFailureError';
  }
}
