import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> & {
	/** Wajib: tombol ikon harus punya nama aksesibel. */
	label: string;
	variant?: 'ghost' | 'outline' | 'ink' | 'primary';
	size?: 'sm' | 'md';
};

const variants = {
	ghost: 'border-transparent bg-transparent text-text-muted hover:bg-surface-muted hover:text-text',
	outline: 'border-border-strong bg-surface text-text hover:bg-surface-muted',
	ink: 'border-ink bg-ink text-on-ink hover:opacity-90',
	primary: 'border-primary bg-primary text-on-primary hover:bg-primary-hover'
} as const;

/** Tombol ikon bulat; target sentuh 44px di ponsel, 32/40px di layar lebih besar. */
export function IconButton({
	label,
	variant = 'ghost',
	size = 'md',
	className,
	type = 'button',
	children,
	...rest
}: IconButtonProps) {
	return (
		<button
			type={type}
			aria-label={label}
			className={cn(
				'inline-grid place-items-center rounded-full border transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50',
				size === 'sm' ? 'h-10 w-10 sm:h-8 sm:w-8' : 'h-11 w-11 sm:h-10 sm:w-10',
				variants[variant],
				className
			)}
			{...rest}
		>
			{children}
		</button>
	);
}
