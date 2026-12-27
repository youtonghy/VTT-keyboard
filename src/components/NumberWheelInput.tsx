import { useState, useEffect, useRef } from "react";
import { inputClassName } from "./FormFields";

interface NumberWheelInputProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
}

export function NumberWheelInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  disabled = false,
}: NumberWheelInputProps) {
  const [internalValue, setInternalValue] = useState(value.toString());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setInternalValue(value.toString());
    }
  }, [value]);

  const clampValue = (num: number) => {
    let next = num;
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;
    return next;
  };

  const commitValue = (valStr: string) => {
    const parsed = parseFloat(valStr);
    if (Number.isNaN(parsed)) {
      setInternalValue(value.toString());
      return;
    }
    const clamped = clampValue(parsed);
    setInternalValue(clamped.toString());
    if (clamped !== value) {
      onChange(clamped);
    }
  };

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (disabled) return;
      e.preventDefault();

      const direction = e.deltaY < 0 ? 1 : -1;
      let num = parseFloat(el.value) || 0;
      num = clampValue(num + direction * step);

      const decimals = step.toString().split(".")[1]?.length || 0;
      num = parseFloat(num.toFixed(decimals));

      setInternalValue(num.toString());
      onChange(num);
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [step, min, max, disabled, onChange]);

  return (
    <input
      ref={inputRef}
      className={inputClassName}
      type="number"
      value={internalValue}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onChange={(e) => {
        const raw = e.target.value;
        setInternalValue(raw);
        const parsed = parseFloat(raw);
        if (!Number.isNaN(parsed)) {
          const clamped = clampValue(parsed);
          if (clamped !== value) {
            onChange(clamped);
          }
        }
      }}
      onBlur={(e) => commitValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commitValue(e.currentTarget.value);
        }
      }}
    />
  );
}
