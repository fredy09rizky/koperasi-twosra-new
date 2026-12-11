import { ORDER_STATUS_META, PICKUP_STATUS_META } from '@koperasi/shared';
import type { OrderStatus, PickupStatus } from '@koperasi/shared';
import { Badge } from './Badge';
import { cn } from '../../lib/cn';

/** Badge status pesanan; label & warna selalu berpasangan (bukan warna saja). */
export function StatusBadge({
	status,
	className,
	withDot = true
}: {
	status: OrderStatus;
	className?: string;
	withDot?: boolean;
}) {
	const meta = ORDER_STATUS_META[status];
	return (
		<Badge tone={meta.tone} dot={withDot} className={className}>
			{meta.label}
		</Badge>
	);
}

/** Badge status pengambilan barang. */
export function PickupBadge({ pickup, className }: { pickup: PickupStatus; className?: string }) {
	const meta = PICKUP_STATUS_META[pickup];
	return (
		<Badge tone={meta.tone} dot className={className}>
			{meta.label}
		</Badge>
	);
}

/** Badge buka/tutup toko. */
export function StoreBadge({ open, className }: { open: boolean; className?: string }) {
	return (
		<Badge tone={open ? 'success' : 'danger'} dot className={cn('uppercase tracking-wide', className)}>
			{open ? 'Buka' : 'Tutup'}
		</Badge>
	);
}
