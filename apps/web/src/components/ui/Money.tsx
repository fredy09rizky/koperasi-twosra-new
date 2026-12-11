import { formatRupiah } from '@koperasi/shared';
import { cn } from '../../lib/cn';

const sizeClass = {
	xs: 'text-xs',
	sm: 'text-sm',
	md: 'text-base',
	lg: 'text-xl',
	xl: 'text-2xl sm:text-3xl'
} as const;

/**
 * Nominal Rupiah. Wajib lewat `formatRupiah` bersama; `mono` dipakai pada konteks struk.
 * Angka selalu tabular agar tidak bergeser saat nilai berubah.
 */
export function Money({
	amount,
	size = 'md',
	mono = false,
	strong = false,
	muted = false,
	className
}: {
	amount: number;
	size?: keyof typeof sizeClass;
	mono?: boolean;
	strong?: boolean;
	muted?: boolean;
	className?: string;
}) {
	return (
		<span
			className={cn(
				'tabular whitespace-nowrap',
				mono && 'font-mono tracking-tight',
				sizeClass[size],
				strong ? 'font-bold' : 'font-medium',
				muted ? 'text-text-muted' : 'text-text',
				className
			)}
		>
			{formatRupiah(amount)}
		</span>
	);
}
