// Preserve the existing Partial<CreateTagDto> request shape and runtime validation.
export type UpdateTagDto = Partial<{ name: string; color?: string }>;
