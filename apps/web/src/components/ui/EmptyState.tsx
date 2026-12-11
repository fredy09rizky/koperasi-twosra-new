import type { ReactNode } from 'react';
import { CircleAlert, Inbox, RefreshCw } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Button } from './Button';

/** Satu komponen empty state untuk semua daftar (katalog, keranjang, pesanan, produk, grafik). */
export function EmptyState({
	title,
	description,
	icon,
	action,
	className
}: {
	title: string;
	description?: string;
	icon?: ReactNode;
	action?: ReactNode;
	className?: string;
}) {
	return (
		<div
			className={cn(
				'flex flex-col items-center justify-center rounded-card border border-dashed border-border-strong bg-surface px-6 py-10 text-center',
				className
			)}
		>
			<div className="mb-3 grid h-11 w-11 place-items-center rounded-control border border-border bg-surface-muted text-text-muted">
				{icon ?? <Inbox aria-hidden="true" className="h-5 w-5" strokeWidth={1.5} />}
			</div>
			<h3 className="font-display text-lg font-semibold text-text">{title}</h3>
			{description ? <p className="mt-1 max-w-sm text-sm text-text-muted">{description}</p> : null}
			{action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
		</div>
	);
}

/** Error state dengan tombol coba lagi — dipakai semua fetch baca. */
export function ErrorState({
	title = 'Data tidak bisa dimuat',
	message,
	onRetry,
	retryLabel = 'Coba lagi',
	className
}: {
	title?: string;
	message?: string;
	onRetry?: () => void;
	retryLabel?: string;
	className?: string;
}) {
	return (
		<div
			role="alert"
			className={cn(
				'flex flex-col items-center justify-center rounded-card border border-danger/25 bg-danger-soft px-6 py-8 text-center',
				className
			)}
		>
			<CircleAlert aria-hidden="true" className="mb-2 h-6 w-6 text-danger" strokeWidth={1.75} />
			<h3 className="font-display text-lg font-semibold text-text">{title}</h3>
			{message ? <p className="mt-1 max-w-md text-sm text-text-muted">{message}</p> : null}
			{onRetry ? (
				<Button
					variant="secondary"
					className="mt-4"
					onClick={onRetry}
					icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
				>
					{retryLabel}
				</Button>
			) : null}
		</div>
	);
}
