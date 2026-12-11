import type { ReactNode } from 'react';
import type { StatusTone } from '@koperasi/shared';
import { cn } from '../../lib/cn';

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'highlight';

const toneClass: Record<BadgeTone, string> = {
	neutral: 'bg-surface-muted text-text-muted',
	primary: 'bg-primary-soft text-primary-text',
	success: 'bg-success-soft text-success',
	warning: 'bg-warning-soft text-warning',
	danger: 'bg-danger-soft text-danger',
	info: 'bg-info-soft text-info',
	highlight: 'bg-highlight text-highlight-text'
};

/** Chip status/filter: satu-satunya tempat radius pill dipakai. */
export function Badge({
	children,
	tone = 'neutral',
	dot = false,
	className
}: {
	children: ReactNode;
	tone?: BadgeTone;
	dot?: boolean;
	className?: string;
}) {
	return (
		<span
			className={cn(
				'inline-flex h-5 max-w-full items-center gap-1 whitespace-nowrap rounded-full px-2 text-xs font-medium',
				toneClass[tone],
				className
			)}
		>
			{dot ? (
				<span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
			) : null}
			<span className="truncate">{children}</span>
		</span>
	);
}

export function statusToneToBadge(tone: StatusTone): BadgeTone {
	return tone;
}
