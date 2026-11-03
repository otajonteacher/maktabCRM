import type { ButtonHTMLAttributes } from 'react';
import { Button as CompactButton } from './compact-ui';
export function Button({asChild, secondary, size, className = '', ...props}: ButtonHTMLAttributes<HTMLButtonElement> & {asChild?: boolean; secondary?: boolean; size?: 'page' | 'card' | 'small'}) {
  return <CompactButton asChild={asChild} size={size} className={`button ${secondary ? 'secondary' : ''} ${className}`} {...props}/>;
}
