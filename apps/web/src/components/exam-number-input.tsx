"use client";
import { Input as UiInput } from "./compact-ui";

import { InputHTMLAttributes, useEffect, useState } from "react";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "defaultValue" | "onChange" | "type"
> & {
  value: number;
  change: (value: number) => void;
};

/** Keep an empty editor empty; the form can still total optional counts as zero. */
export function ExamNumberInput({ value, change, ...props }: Props) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText((old) => (Number(old) === value ? old : String(value)));
  }, [value]);
  return (
    <UiInput
      {...props}
      type="number"
      value={text}
      onChange={(event) => {
        const raw = event.target.value;
        const next = raw === "" ? 0 : Number(raw);
        if (!Number.isFinite(next)) return;
        setText(raw === "" ? "" : String(next));
        change(next);
      }}
    />
  );
}
