import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

type CardProps = {
	children: ReactNode;
	className?: string;
	padding?: 'none' | 'sm' | 'md' | 'lg';
	as?: 'div' | 'section' | 'article' | 'li';
};

const paddingClass = {
	none: '',
	sm: 'p-3',
	md: 'p-4',
	lg: 'p-4 sm:p-5'
} as const;

/** Kartu outlined 1px di kanvas kertas — tanpa bayangan (bayangan hanya untuk overlay). */
export function Card({ children, className, padding = 'md', as = 'div' }: CardProps) {
	const Tag = as;
	return (
		<Tag className={cn('rounded-card border border-border bg-surface', paddingClass[padding], className)}>
			{children}
		</Tag>
	);
}

export function CardHeader({
	title,
	description,
	action,
	className
}: {
	title: ReactNode;
	description?: ReactNode;
	action?: ReactNode;
	className?: string;
}) {
	return (
		<div className={cn('flex flex-wrap items-start justify-between gap-3', className)}>
			<div className="min-w-0">
				<h2 className="font-display text-lg font-semibold leading-tight text-text">{title}</h2>
				{description ? <p className="mt-0.5 text-sm text-text-muted">{description}</p> : null}
			</div>
			{action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
		</div>
	);
}

/**
 * Garis perforasi struk — detail signature "buku kas koperasi".
 * Dipakai di kartu transaksi, QRIS, ringkasan, dan verifikasi.
 */
export function Perforation({ className }: { className?: string }) {
	return <hr aria-hidden="true" className={cn('perforation my-4', className)} />;
}

/** Label mono uppercase di atas nilai transaksional. */
export function MonoMeta({
	children,
	className,
	as = 'span'
}: {
	children: ReactNode;
	className?: string;
	as?: 'span' | 'p' | 'dt';
}) {
	const Tag = as;
	return <Tag className={cn('mono-label block', className)}>{children}</Tag>;
}

/** Baris rincian struk: label kiri, nilai kanan (tabular). */
export function ReceiptRow({
	label,
	children,
	emphasis = false,
	mono = false
}: {
	label: ReactNode;
	children: ReactNode;
	emphasis?: boolean;
	mono?: boolean;
}) {
	return (
		<div className={cn('flex items-baseline justify-between gap-4', emphasis && 'text-md')}>
			<span className={cn('text-sm', emphasis ? 'font-semibold text-text' : 'text-text-muted')}>
				{label}
			</span>
			<span
				className={cn(
					'tabular text-right',
					mono && 'font-mono',
					emphasis ? 'text-base font-bold text-text' : 'text-sm font-medium text-text'
				)}
			>
				{children}
			</span>
		</div>
	);
}
