import type { ComponentProps } from "react";

export function Field({ label, ...props }: ComponentProps<"input"> & { label: string }) {
  return (
    <label className="field">
      <span className="text-xs leading-[14px] text-muted-foreground">{label}</span>
      <input data-slot="input" required {...props} />
    </label>
  );
}
