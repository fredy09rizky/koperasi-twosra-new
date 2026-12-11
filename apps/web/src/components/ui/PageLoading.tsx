import { Spinner } from './Spinner';

/** Layar loading penuh untuk Suspense rute dan pemeriksaan sesi (tanpa layar kosong). */
export function PageLoading({ label = 'Memuat…' }: { label?: string }) {
	return (
		<div className="flex min-h-[55dvh] w-full flex-col items-center justify-center gap-3 px-4 py-16 text-center">
			<Spinner className="h-6 w-6 text-primary" label={label} />
			<p className="text-sm text-text-muted" aria-live="polite">
				{label}
			</p>
		</div>
	);
}
