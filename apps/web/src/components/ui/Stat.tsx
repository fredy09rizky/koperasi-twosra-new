import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

/** Kartu KPI admin: label kecil, nilai besar tabular, catatan pendek. */
export function Stat({
	label,
	value,
	hint,
	icon,
	className
}: {
	label: string;
	value: ReactNode;
	hint?: ReactNode;
	icon?: ReactNode;
	className?: string;
}) {
	return (
		<div className={cn('rounded-card border border-border bg-surface p-4', className)}>
			<div className="flex items-start justify-between gap-2">
				<p className="text-sm text-text-muted">{label}</p>
				{icon ? <span className="text-text-subtle">{icon}</span> : null}
			</div>
			<p className="tabular mt-1.5 font-display text-2xl font-bold leading-none text-text sm:text-[28px]">
				{value}
			</p>
			{hint ? <p className="mt-1.5 text-xs text-text-muted">{hint}</p> : null}
		</div>
	);
}
