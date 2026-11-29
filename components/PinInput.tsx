import React from 'react';

interface PinInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

const PinInput: React.FC<PinInputProps> = ({ label, value, onChange, disabled = false }) => (
  <div className="relative w-fit" aria-label={label}>
    <div aria-hidden="true" className="grid grid-cols-4 gap-2">
      {Array.from({ length: 4 }, (_, index) => (
        <span key={index} className="flex h-12 w-12 items-center justify-center rounded-lg border border-slate-300 bg-white text-2xl font-black text-slate-800">
          {value[index] ? '•' : ''}
        </span>
      ))}
    </div>
    <input
      aria-label={label}
      type="password"
      inputMode="numeric"
      autoComplete="off"
      pattern="[0-9]*"
      maxLength={4}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 4))}
      className="absolute inset-0 h-full w-full cursor-text opacity-0 disabled:cursor-not-allowed"
    />
  </div>
);

export default PinInput;
