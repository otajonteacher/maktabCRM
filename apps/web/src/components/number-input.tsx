'use client';
import { Input as UiInput } from "./compact-ui";


import { forwardRef, useEffect, useRef, useState, type InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue'> & {
    value: number | string | undefined;
};

// Keep the text draft separate from numeric calculation state. In particular,
// Number('') must never turn a field the user cleared into a visible zero.
export const NumberInput = forwardRef<HTMLInputElement, Props>(function NumberInput({ value, onChange, onBlur, required = true, ...props }, ref) {
    const [draft, setDraft] = useState(value === undefined ? '' : String(value));
    const reported = useRef<number | string | undefined>(value);
    useEffect(() => {
        if (!Object.is(value, reported.current)) {
            reported.current = value;
            setDraft(value === undefined ? '' : String(value));
        }
    }, [value]);
    return <UiInput {...props} ref={ref} type="number" required={required} value={draft} onChange={event => {
        const raw = event.currentTarget.value;
        const text = /^-?\d+$/.test(raw) ? String(Number(raw)) : raw;
        if (text !== raw) event.currentTarget.value = text;
        setDraft(text);
        reported.current = Number(text);
        onChange?.(event);
    }} onBlur={event => {
        // Autosave handlers must not interpret clearing an input as saving 0.
        if (required && event.currentTarget.value === '') return;
        onBlur?.(event);
    }} />;
});
