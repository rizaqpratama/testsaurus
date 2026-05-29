declare namespace vi {
  type Mock<T extends (...args: any[]) => any = (...args: any[]) => any> = import('vitest').Mock<T>;
  type SpyInstance<T extends (...args: any[]) => any = (...args: any[]) => any> = import('vitest').MockInstance<T>;
}
