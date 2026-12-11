import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { cn } from '../../lib/cn';

/** Header halaman konsisten: judul di kiri, aksi di kanan (HP: aksi turun ke bawah). */
export function PageHeader({
	title,
	description,
	actions,
	eyebrow,
	back,
	className
}: {
	title: ReactNode;
	description?: ReactNode;
	actions?: ReactNode;
	eyebrow?: ReactNode;
	back?: { to: string; label: string };
	className?: string;
}) {
	return (
		<div className={cn('mb-5 flex flex-col gap-3 sm:mb-6', className)}>
			{back ? (
				<Link
					to={back.to}
					className="inline-flex w-fit items-center gap-1 text-sm font-medium text-text-muted hover:text-text"
				>
					<ChevronLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
					{back.label}
				</Link>
			) : null}
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div className="min-w-0">
					{eyebrow ? <p className="mono-label mb-1">{eyebrow}</p> : null}
					<h1 className="text-2xl font-bold leading-tight text-text sm:text-3xl">{title}</h1>
					{description ? <p className="mt-1 text-sm text-text-muted">{description}</p> : null}
				</div>
				{actions ? (
					<div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">{actions}</div>
				) : null}
			</div>
		</div>
	);
}
