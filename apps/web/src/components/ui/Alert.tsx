import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { cn } from '../../lib/cn';

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const toneClass: Record<AlertTone, string> = {
	info: 'border-info/25 bg-info-soft text-info',
	success: 'border-success/25 bg-success-soft text-success',
	warning: 'border-warning/30 bg-warning-soft text-warning',
	danger: 'border-danger/25 bg-danger-soft text-danger'
};

const toneIcon = {
	info: Info,
	success: CircleCheck,
	warning: TriangleAlert,
	danger: CircleAlert
} as const;

/** Pesan inline di dalam halaman (bukan toast) untuk konteks yang perlu dibaca ulang. */
export function Alert({
	tone = 'info',
	title,
	children,
	action,
	className
}: {
	tone?: AlertTone;
	title?: ReactNode;
	children?: ReactNode;
	action?: ReactNode;
	className?: string;
}) {
	const Icon = toneIcon[tone];
	return (
		<div
			role={tone === 'danger' ? 'alert' : 'status'}
			className={cn(
				'flex items-start gap-2.5 rounded-control border p-3 text-sm leading-snug',
				toneClass[tone],
				className
			)}
		>
			<Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
			<div className="min-w-0 flex-1 text-text">
				{title ? <p className="font-semibold text-text">{title}</p> : null}
				{children ? <div className="text-text-muted">{children}</div> : null}
			</div>
			{action ? <div className="shrink-0">{action}</div> : null}
		</div>
	);
}
