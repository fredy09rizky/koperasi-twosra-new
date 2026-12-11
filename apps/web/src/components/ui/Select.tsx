import type { SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { controlClass } from './control-class';

type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'> & {
	invalid?: boolean;
};

/** Select native dengan chevron kustom (pemilih OS tetap native di mobile). */
export function Select({ invalid = false, className, children, ...rest }: SelectProps) {
	return (
		<span className="relative block">
			<select
				aria-invalid={invalid || undefined}
				className={controlClass(invalid, `appearance-none pr-9 ${className ?? ''}`)}
				{...rest}
			>
				{children}
			</select>
			<ChevronDown
				aria-hidden="true"
				className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
				strokeWidth={1.75}
			/>
		</span>
	);
}
