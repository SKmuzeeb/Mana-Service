import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from '@/components/pictures';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-control font-medium transition-[background,border-color,color,transform] duration-150 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-brand text-white hover:bg-brand-hover',
        outline: 'border border-line-strong bg-white text-ink hover:border-line-hover hover:bg-canvas',
        ghost: 'text-muted hover:bg-hover hover:text-ink',
        soft: 'bg-brand-soft text-brand-deep hover:bg-brand-soft-hover',
        danger: 'bg-danger text-white hover:bg-[#9c2e27]',
        dangerOutline: 'border border-line-strong bg-white text-danger hover:border-danger/40 hover:bg-danger-soft',
      },
      size: { sm: 'h-8 px-2.5 text-xs', md: 'h-control px-3.5 text-sm', lg: 'h-11 px-5 text-base', icon: 'size-control', iconSm: 'size-8' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);
type Props = ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean; loading?: boolean };
export function Button({ className, variant, size, asChild, loading, children, disabled, type = 'button', ...p }: Props) {
  if (asChild) return <Slot.Root className={cn(buttonVariants({ variant, size }), className)} {...p}>{children}</Slot.Root>;
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} aria-busy={loading || undefined} {...p}>{loading && <LoaderCircle className="animate-spin" />}{children}</button>;
}
