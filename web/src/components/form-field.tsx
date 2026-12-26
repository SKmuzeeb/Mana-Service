import { Controller, get, useFormContext, type ControllerRenderProps } from 'react-hook-form';
import type { ReactNode } from 'react';
import { Field } from './ui/fields';

type A = { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string };
/** Connects one labelled control to the surrounding form, including errors sent back by the server. */
export function FormField({ name, label, hint, required, className, children }: { name: string; label: ReactNode; hint?: ReactNode; required?: boolean; className?: string; children: (f: ControllerRenderProps<any, any>, a: A) => ReactNode }) {
  const { control, formState: { errors } } = useFormContext();
  const err: any = get(errors, name);
  return <Controller name={name} control={control} render={({ field }) => <Field label={label} hint={hint} required={required} className={className} error={err?.message ?? err?.root?.message}>{(a) => children(field, a)}</Field>} />;
}
