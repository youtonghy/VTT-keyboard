import { useMemo } from "react";
import {
  SettingsSelect,
  type SettingsSelectOption,
} from "@/components/premium/settings-pages/settings-shared";

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
}

export interface SelectOptionGroup {
  label: string;
  options: SelectOption[];
}

interface CustomSelectProps {
  value: string;
  options?: SelectOption[];
  groups?: SelectOptionGroup[];
  onChange: (value: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

const toSettingsOption = (
  option: SelectOption,
  group?: string,
): SettingsSelectOption => ({
  id: option.value,
  label: option.label,
  description: option.description,
  group,
});

export function CustomSelect({
  value,
  options,
  groups,
  onChange,
  disabled = false,
  ariaLabel,
  className,
}: CustomSelectProps) {
  const selectOptions = useMemo(
    () =>
      groups
        ? groups.flatMap((group) =>
            group.options.map((option) => toSettingsOption(option, group.label)),
          )
        : (options ?? []).map((option) => toSettingsOption(option)),
    [groups, options],
  );

  return (
    <SettingsSelect
      options={selectOptions}
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      label={ariaLabel}
      className={className}
    />
  );
}
