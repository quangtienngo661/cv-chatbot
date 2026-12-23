import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';

/** shadcn/ui's Button, with the variants drawn from this app's tokens. */
const buttonVariants = cva(
  [
    'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap px-4 font-medium',
    'border border-transparent transition-[background-color,border-color] duration-150 ease-[ease]',
    'active:[transform:translateY(1px)]',
    'disabled:cursor-not-allowed disabled:bg-tint disabled:text-muted disabled:[transform:none]',
    'aria-disabled:cursor-not-allowed aria-disabled:bg-tint aria-disabled:text-muted aria-disabled:[transform:none]',
  ],
  {
    variants: {
      variant: {
        default: 'bg-green text-on-green hover:bg-green-hover',
        line: 'border-line-strong bg-surface text-ink hover:bg-tint',
        // Sits on the green header.
        bare: 'bg-transparent px-3 text-inherit hover:bg-green-hover [@media(width<=420px)]:px-2 [@media(width<=420px)]:text-sm/[1.6]',
      },
      size: {
        default: '',
        icon: 'min-h-12 w-12 flex-none px-0',
      },
      // A variant, not a class of the caller's: cn does not see that `rounded-control` sets the same property.
      shape: {
        control: 'rounded-control',
        pill: 'rounded-[22px]',
      },
    },
    defaultVariants: { variant: 'default', size: 'default', shape: 'control' },
  },
);

type Props = ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, shape, asChild = false, type = 'button', ...props }: Props) {
  const Component = asChild ? Slot.Root : 'button';
  return <Component type={type} className={cn(buttonVariants({ variant, size, shape }), className)} {...props} />;
}
