import { cn } from '../../lib/cn';

/** Blok skeleton dengan bentuk menyerupai konten akhir (tidak ada layout jump). */
export function Skeleton({ className }: { className?: string }) {
	return <div aria-hidden="true" className={cn('animate-pulse rounded-md bg-surface-muted', className)} />;
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
	return (
		<div className={cn('space-y-2', className)}>
			{Array.from({ length: lines }, (_, index) => (
				<Skeleton key={index} className={cn('h-3', index === lines - 1 ? 'w-2/3' : 'w-full')} />
			))}
		</div>
	);
}

/** Skeleton grid katalog (2/3/4 kolom sesuai breakpoint). */
export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
	return (
		<div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4" aria-hidden="true">
			{Array.from({ length: count }, (_, index) => (
				<div key={index} className="rounded-card border border-border bg-surface p-2.5">
					<Skeleton className="aspect-square w-full rounded-control" />
					<Skeleton className="mt-3 h-3 w-1/3" />
					<Skeleton className="mt-2 h-4 w-5/6" />
					<Skeleton className="mt-2 h-5 w-1/2" />
					<Skeleton className="mt-3 h-9 w-full rounded-control" />
				</div>
			))}
		</div>
	);
}

export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
	return (
		<div className="overflow-hidden rounded-card border border-border bg-surface" aria-hidden="true">
			<div className="border-b border-border bg-surface-muted px-4 py-3">
				<Skeleton className="h-3 w-40" />
			</div>
			{Array.from({ length: rows }, (_, row) => (
				<div
					key={row}
					className="flex items-center gap-4 border-b border-border px-4 py-3 last:border-0"
				>
					{Array.from({ length: columns }, (_, column) => (
						<Skeleton key={column} className={cn('h-3', column === 0 ? 'w-1/4' : 'flex-1')} />
					))}
				</div>
			))}
		</div>
	);
}
