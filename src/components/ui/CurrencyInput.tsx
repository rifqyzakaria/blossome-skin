'use client';

import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils/cn';
import { parseCurrencyInput, roundMoney } from '@/lib/utils/currency';

interface CurrencyInputProps {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

const numberFormat = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 2,
});

export function CurrencyInput({
  id,
  value,
  onChange,
  placeholder = '0',
  disabled = false,
  className,
}: CurrencyInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>('');

  useEffect(() => {
    if (!focused) {
      setDraft(value === 0 ? '0' : numberFormat.format(roundMoney(value)));
    }
  }, [value, focused]);

  return (
    <div className={cn('relative flex items-center', className)}>
      <span className="pointer-events-none absolute left-3.5 text-xs font-medium text-ink-muted">
        Rp
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        disabled={disabled}
        placeholder={placeholder}
        value={focused ? draft : value === 0 ? '0' : numberFormat.format(roundMoney(value))}
        onFocus={() => {
          setFocused(true);
          setDraft(value === 0 ? '' : String(roundMoney(value)));
        }}
        onChange={(e) => {
          const nextRaw = e.target.value;
          setDraft(nextRaw);
          onChange(parseCurrencyInput(nextRaw));
        }}
        onBlur={() => {
          setFocused(false);
          onChange(parseCurrencyInput(draft));
        }}
        className="w-full bg-surface text-ink-primary placeholder:text-ink-muted border border-hairline rounded-xl pl-10 pr-3.5 py-2.5 text-sm tabular-nums luxury-transition focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:bg-subtle/70 disabled:text-ink-muted disabled:opacity-60 disabled:cursor-not-allowed"
      />
    </div>
  );
}
