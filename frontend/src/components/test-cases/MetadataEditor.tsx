'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';

interface MetadataItem {
  key: string;
  value: string;
}

interface MetadataEditorProps {
  items: MetadataItem[];
  onChange: (items: MetadataItem[]) => void;
}

export default function MetadataEditor({ items, onChange }: MetadataEditorProps) {
  const add = () => onChange([...items, { key: '', value: '' }]);

  const update = (index: number, field: 'key' | 'value', val: string) => {
    const next = items.map((item, i) =>
      i === index ? { ...item, [field]: val } : item,
    );
    onChange(next);
  };

  const remove = (index: number) => {
    onChange(items.filter((_, i) => i !== index));
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Metadata</label>
        <Button type="button" variant="ghost" size="sm" onClick={add} data-testid="metadata-add-field">
          + Add field
        </Button>
      </div>
      {items.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 text-xs text-gray-400 dark:text-gray-500 px-1">
            <span>Key</span>
            <span>Value</span>
            <span />
          </div>
          {items.map((item, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
              <Input
                value={item.key}
                onChange={(e) => update(i, 'key', e.target.value)}
                placeholder="author"
                data-testid={`metadata-key-${i}`}
              />
              <Input
                value={item.value}
                onChange={(e) => update(i, 'value', e.target.value)}
                placeholder="value"
                data-testid={`metadata-value-${i}`}
              />
              <button
                type="button"
                onClick={() => remove(i)}
                className="text-gray-400 hover:text-red-500 transition-colors p-1"
                data-testid={`metadata-remove-${i}`}
                aria-label="Remove metadata field"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      )}
      {items.length === 0 && (
        <p className="text-xs text-gray-400 dark:text-gray-500 py-1">No metadata fields added</p>
      )}
    </div>
  );
}
