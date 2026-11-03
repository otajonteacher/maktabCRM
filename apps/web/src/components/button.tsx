import { Slot } from '@radix-ui/react-slot';
import type { ButtonHTMLAttributes } from 'react';
export function Button({asChild, secondary, className = '', ...props}: ButtonHTMLAttributes<HTMLButtonElement> & {asChild?: boolean; secondary?: boolean}) {
  const Component = asChild ? Slot : 'button';
  return <Component className={`button ${secondary ? 'secondary' : ''} ${className}`} {...props}/>;
}
