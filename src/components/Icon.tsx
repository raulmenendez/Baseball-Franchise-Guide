import type { LucideIcon, LucideProps } from 'lucide-react';
import { forwardRef } from 'react';

/** Line icon sized to the text around it (same set and stroke as the mobile bottom bar). */
export function Ic({ as: Icon, className = '', ...rest }: { as: LucideIcon; className?: string } & LucideProps) {
  return <Icon className={`ic ${className}`} strokeWidth={2} aria-hidden {...rest} />;
}

/** Baseball in the same line style (the icon set has none). */
export const Baseball = forwardRef<SVGSVGElement, LucideProps>(function Baseball({ size = 24, strokeWidth = 2, color = 'currentColor', ...rest }, ref) {
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...rest}>
      <circle cx="12" cy="12" r="10" />
      <path d="M5.2 4.7a10 10 0 0 1 0 14.6" />
      <path d="M18.8 4.7a10 10 0 0 0 0 14.6" />
      <path d="M6.6 8.3l1.6-.4M7.3 12h1.6M6.6 15.7l1.6.4M17.4 8.3l-1.6-.4M16.7 12h-1.6M17.4 15.7l-1.6.4" />
    </svg>
  );
}) as unknown as LucideIcon;
