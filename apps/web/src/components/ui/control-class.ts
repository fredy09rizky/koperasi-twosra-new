import { cn } from '../../lib/cn';

/** Kelas dasar seluruh kontrol formulir: tinggi = tinggi tombol, radius token. */
export function controlClass(invalid = false, className?: string): string {
	return cn(
		'w-full min-h-10 rounded-control border bg-surface px-3 text-md text-text transition-colors duration-150',
		'placeholder:text-text-subtle',
		'focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
		'disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-muted',
		invalid ? 'border-danger focus:border-danger' : 'border-border-strong',
		className
	);
}
