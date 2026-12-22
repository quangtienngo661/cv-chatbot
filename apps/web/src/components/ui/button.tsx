import type { ButtonHTMLAttributes } from 'react';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** 'line' is outlined; 'bare' sits on the green header. */
  variant?: 'solid' | 'line' | 'bare';
};

export function Button({ variant = 'solid', className, type = 'button', ...props }: Props) {
  const classes = ['btn', variant === 'solid' ? '' : variant, className].filter(Boolean).join(' ');
  return <button type={type} className={classes} {...props} />;
}
