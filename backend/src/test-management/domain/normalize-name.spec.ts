import { describe, it, expect } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { normalizeName, normalizeNameLoose } from './normalize-name';

describe('normalizeName', () => {
  it('strips leading and trailing spaces', () => {
    expect(normalizeName('  Login works  ', 'Title')).toBe('Login works');
  });

  it('leaves internal spacing alone', () => {
    expect(normalizeName('  Login   works  ', 'Title')).toBe('Login   works');
  });

  it('strips whitespace Postgres BTRIM would not — tabs, newlines, NBSP', () => {
    expect(normalizeName('\tLogin works\n', 'Title')).toBe('Login works');
    expect(normalizeName('\u00A0Login works\u00A0', 'Title')).toBe('Login works');
  });

  it('returns an already-clean value unchanged', () => {
    expect(normalizeName('Login works', 'Title')).toBe('Login works');
  });

  it('rejects a value that is only whitespace', () => {
    expect(() => normalizeName('   ', 'Title')).toThrow(BadRequestException);
    expect(() => normalizeName('\t\n', 'Title')).toThrow(BadRequestException);
  });

  it('rejects an empty value', () => {
    expect(() => normalizeName('', 'Title')).toThrow(BadRequestException);
  });

  it('names the field in the error', () => {
    expect(() => normalizeName('  ', 'Folder name')).toThrow('Folder name is required');
  });
});

describe('normalizeNameLoose', () => {
  it('trims like normalizeName', () => {
    expect(normalizeNameLoose('  Login works  ')).toBe('Login works');
  });

  it('returns an empty string instead of throwing on a blank', () => {
    expect(normalizeNameLoose('   ')).toBe('');
  });

  it('tolerates null and undefined', () => {
    expect(normalizeNameLoose(null)).toBe('');
    expect(normalizeNameLoose(undefined)).toBe('');
  });
});
