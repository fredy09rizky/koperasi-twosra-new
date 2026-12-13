import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'dangerOutline';
export type ButtonSize = 'sm' | 'md' | 'lg';

const baseClass =
	'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control border font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none';

const variantClass: Record<ButtonVariant, string> = {
	primary: 'border-transparent bg-primary text-on-primary hover:bg-primary-hover',
	secondary: 'border-border-strong bg-surface text-text hover:bg-surface-muted',
	outline: 'border-primary/60 bg-transparent text-primary-text hover:bg-primary-soft',
	ghost: 'border-transparent bg-transparent text-text-muted hover:bg-surface-muted hover:text-text',
	danger: 'border-transparent bg-danger text-white hover:brightness-95',
	dangerOutline: 'border-danger/40 bg-transparent text-danger hover:bg-danger-soft'
};

const sizeClass: Record<ButtonSize, string> = {
	// Target sentuh >= 44px di ponsel; desktop boleh lebih rapat (DESIGN.md §6).
	sm: 'h-10 px-3 text-xs sm:h-8',
	md: 'h-11 px-4 text-sm sm:h-10',
	lg: 'h-12 px-6 text-md'
};

export function buttonClass(
	options: {
		variant?: ButtonVariant;
		size?: ButtonSize;
		block?: boolean;
		className?: string;
	} = {}
): string {
	return cn(
		baseClass,
		variantClass[options.variant ?? 'primary'],
		sizeClass[options.size ?? 'md'],
		options.block && 'w-full',
		options.className
	);
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: ButtonVariant;
	size?: ButtonSize;
	block?: boolean;
	loading?: boolean;
	loadingLabel?: string;
	icon?: ReactNode;
	iconRight?: ReactNode;
};

export function Button({
	variant = 'primary',
	size = 'md',
	block = false,
	loading = false,
	loadingLabel,
	icon,
	iconRight,
	className,
	children,
	disabled,
	type = 'button',
	...rest
}: ButtonProps) {
	return (
		<button
			type={type}
			className={buttonClass({ variant, size, block, className })}
			disabled={disabled || loading}
			aria-busy={loading || undefined}
			{...rest}
		>
			{loading ? <Spinner className="h-4 w-4" label={loadingLabel ?? 'Memproses'} /> : icon}
			<span className="truncate">{children}</span>
			{!loading ? iconRight : null}
		</button>
	);
}
