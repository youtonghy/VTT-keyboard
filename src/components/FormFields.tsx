import { useId, type ReactNode, type Ref } from "react";
import { Input } from "@/components/motion/input";
import { Switch } from "@/components/motion/switch";
import { SettingsFieldRow } from "@/components/settings/SettingsPrimitives";
import { cn } from "@/lib/utils";

export const inputClassName =
  "h-10 w-full min-w-0 rounded-full border border-border bg-background px-3.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

export const textAreaClassName =
  "w-full min-w-0 resize-y rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm leading-6 text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring";

interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** 左侧标签、右侧控件的双栏表单行，与 beUI Pro settings-profile 对齐。 */
export function Field({ label, htmlFor, hint, children, className }: FieldProps) {
  if (!label) {
    return (
      <div className={cn("min-w-0", className)}>
        {children}
        {hint ? (
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <SettingsFieldRow
      label={label}
      htmlFor={htmlFor}
      hint={hint}
      className={className}
    >
      {children}
    </SettingsFieldRow>
  );
}

interface InputFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  hint?: ReactNode;
  disabled?: boolean;
  rightIcon?: ReactNode;
}

export function InputField({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  hint,
  disabled,
  rightIcon,
}: InputFieldProps) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <Input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        rightIcon={rightIcon}
        onChange={onChange}
        className="w-full"
      />
    </Field>
  );
}

interface TextAreaFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  spellCheck?: boolean;
  hint?: ReactNode;
  textareaRef?: Ref<HTMLTextAreaElement>;
}

export function TextAreaField({
  label,
  value,
  onChange,
  rows = 3,
  spellCheck,
  hint,
  textareaRef,
}: TextAreaFieldProps) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <textarea
        id={id}
        ref={textareaRef}
        className={textAreaClassName}
        value={value}
        rows={rows}
        spellCheck={spellCheck}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

interface ToggleFieldProps {
  label: string;
  description?: ReactNode;
  isSelected: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  /** 可选附加内容（如 HintIcon），放在标签之后。 */
  children?: ReactNode;
}

/** 左侧标签与说明、右侧开关的设置行。 */
export function ToggleField({
  label,
  description,
  isSelected,
  onChange,
  disabled,
  children,
}: ToggleFieldProps) {
  return (
    <div className="flex max-w-2xl items-start justify-between gap-4">
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
          <span className="min-w-0">{label}</span>
          {children}
        </div>
        {description ? (
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <Switch
        checked={isSelected}
        onCheckedChange={onChange}
        disabled={disabled}
        ariaLabel={label}
        className="min-h-9 shrink-0"
      />
    </div>
  );
}
