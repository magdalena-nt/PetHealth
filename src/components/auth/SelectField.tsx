import type { ReactNode } from "react";
import { FieldFrame, fieldClass } from "@/components/auth/FormField";

interface SelectFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  /** Shown while nothing is chosen, which is the empty value. */
  placeholder: string;
  error?: string;
  icon: ReactNode;
  autoFocus?: boolean;
}

export function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
  error,
  icon,
  autoFocus,
}: SelectFieldProps) {
  return (
    <FieldFrame id={id} label={label} error={error} icon={icon}>
      <select
        id={id}
        name={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        autoFocus={autoFocus}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={fieldClass(error)}
      >
        {/* The options open in the browser's own list, which may ignore the page's dark background. */}
        <option value="" className="bg-[#0f1529]">
          {placeholder}
        </option>
        {options.map((option) => (
          <option key={option.value} value={option.value} className="bg-[#0f1529]">
            {option.label}
          </option>
        ))}
      </select>
    </FieldFrame>
  );
}
