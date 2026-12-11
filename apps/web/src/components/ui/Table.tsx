import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

type Align = 'left' | 'right' | 'center';

const alignClass: Record<Align, string> = {
	left: 'text-left',
	right: 'text-right',
	center: 'text-center'
};

/** Tabel dasar: scroll di dalam kartu (halaman tidak pernah scroll horizontal). */
export function Table({
	children,
	className,
	caption
}: {
	children: ReactNode;
	className?: string;
	caption?: string;
}) {
	return (
		<div className={cn('w-full overflow-x-auto rounded-card border border-border bg-surface', className)}>
			<table className="w-full border-collapse text-left text-sm">
				{caption ? <caption className="sr-only">{caption}</caption> : null}
				{children}
			</table>
		</div>
	);
}

export function THead({ children }: { children: ReactNode }) {
	return (
		<thead className="border-b border-border bg-surface-muted text-xs font-medium text-text-muted">
			{children}
		</thead>
	);
}

export function TBody({ children }: { children: ReactNode }) {
	return <tbody className="divide-y divide-border">{children}</tbody>;
}

export function TR({
	children,
	className,
	interactive = false
}: {
	children: ReactNode;
	className?: string;
	interactive?: boolean;
}) {
	return (
		<tr className={cn(interactive && 'transition-colors hover:bg-surface-muted', className)}>
			{children}
		</tr>
	);
}

export function TH({
	children,
	align = 'left',
	className
}: {
	children?: ReactNode;
	align?: Align;
	className?: string;
}) {
	return (
		<th
			scope="col"
			className={cn('whitespace-nowrap px-4 py-2.5 font-medium', alignClass[align], className)}
		>
			{children}
		</th>
	);
}

export function TD({
	children,
	label,
	align = 'left',
	className
}: {
	children: ReactNode;
	label?: string;
	align?: Align;
	className?: string;
}) {
	return (
		<td data-label={label} className={cn('px-4 py-3 align-middle', alignClass[align], className)}>
			{children}
		</td>
	);
}
