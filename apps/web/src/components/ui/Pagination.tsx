import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/cn';

/** Pagination ringkas: "Menampilkan x–y dari n" + prev/next. */
export function Pagination({
	page,
	totalPages,
	total,
	limit,
	onPageChange,
	className
}: {
	page: number;
	totalPages: number;
	total: number;
	limit: number;
	onPageChange: (page: number) => void;
	className?: string;
}) {
	const safeTotalPages = Math.max(1, totalPages);
	const start = total === 0 ? 0 : (page - 1) * limit + 1;
	const end = Math.min(page * limit, total);

	return (
		<nav
			aria-label="Navigasi halaman"
			className={cn('flex flex-wrap items-center justify-between gap-3 pt-3', className)}
		>
			<p className="text-xs text-text-muted" aria-live="polite">
				{total === 0 ? 'Tidak ada data' : `Menampilkan ${start}–${end} dari ${total}`}
			</p>
			<div className="flex items-center gap-2">
				<button
					type="button"
					onClick={() => onPageChange(page - 1)}
					disabled={page <= 1}
					className="inline-flex h-11 items-center gap-1 rounded-control border border-border-strong px-3 text-xs font-medium text-text transition-colors hover:bg-surface-muted disabled:pointer-events-none disabled:opacity-40 sm:h-9 sm:px-2.5"
				>
					<ChevronLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
					<span className="hidden sm:inline">Sebelumnya</span>
				</button>
				<span className="tabular px-1 text-xs text-text-muted">
					{page} / {safeTotalPages}
				</span>
				<button
					type="button"
					onClick={() => onPageChange(page + 1)}
					disabled={page >= safeTotalPages}
					className="inline-flex h-11 items-center gap-1 rounded-control border border-border-strong px-3 text-xs font-medium text-text transition-colors hover:bg-surface-muted disabled:pointer-events-none disabled:opacity-40 sm:h-9 sm:px-2.5"
				>
					<span className="hidden sm:inline">Berikutnya</span>
					<ChevronRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
				</button>
			</div>
		</nav>
	);
}
