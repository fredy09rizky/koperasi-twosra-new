import { LoaderCircle } from 'lucide-react';
import { cn } from '../../lib/cn';

/** Spinner kecil di dalam tombol / area sempit. */
export function Spinner({ className, label }: { className?: string; label?: string }) {
	return (
		<span className="inline-flex items-center gap-2" role="status" aria-live="polite">
			<LoaderCircle
				aria-hidden="true"
				className={cn('h-4 w-4 animate-spin', className)}
				strokeWidth={2}
			/>
			{label ? <span className="sr-only">{label}</span> : null}
		</span>
	);
}
