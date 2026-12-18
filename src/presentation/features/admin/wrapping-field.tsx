"use client";

import type { TextareaHTMLAttributes } from "react";

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & { type?: "text" | "url" };

/** Wrap long editorial values visually while keeping them single-line in storage. */
export function WrappingField({ className, type, onChange, ...props }: Props) {
  return (
    <textarea
      {...props}
      rows={2}
      inputMode={type === "url" ? "url" : props.inputMode}
      className={className + " block min-w-0 max-h-60 [field-sizing:content] [overflow-wrap:anywhere]"}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
      }}
      onChange={(event) => {
        const field = event.currentTarget;
        if (/[\r\n]/.test(field.value)) field.value = field.value.replace(/[\r\n]/g, "");
        if (type === "url") {
          const validator = document.createElement("input");
          validator.type = "url";
          validator.value = field.value;
          field.setCustomValidity(validator.validationMessage);
        }
        onChange?.(event);
      }}
    />
  );
}
