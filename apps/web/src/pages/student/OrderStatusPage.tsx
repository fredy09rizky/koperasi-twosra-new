import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, RefreshCw, Search } from 'lucide-react';
import { ORDER_STATUS_META, formatWibTime } from '@koperasi/shared';
import { ApiError, api } from '../../lib/api';
import { queryKeys } from '../../lib/query';
import { buttonClass } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { Skeleton } from '../../components/ui/Skeleton';
import { TokenForm } from '../../components/student/TokenForm';
import {
	ClosedPanel,
	OrderIdentity,
	PaidPanel,
	PaymentPanel,
	RejectedPanel,
	WaitingPanel
} from '../../components/student/OrderPanels';

/** /pesanan/:token — enam status pesanan, masing-masing dengan aksinya sendiri. */
export function OrderStatusPage() {
	const { token = '' } = useParams<{ token: string }>();

	const { data: store } = useQuery({
		queryKey: queryKeys.store,
		queryFn: api.store,
		staleTime: 60_000
	});

	const orderQuery = useQuery({
		queryKey: queryKeys.order(token),
		queryFn: () => api.order(token),
		enabled: token.length > 0,
		staleTime: 10_000,
		// Polling 20 detik hanya saat menunggu verifikasi dan halaman terbuka.
		refetchInterval: (query) => (query.state.data?.status === 'MENUNGGU_VERIFIKASI' ? 20_000 : false)
	});

	const order = orderQuery.data;

	if (orderQuery.isLoading) {
		return (
			<div className="container-page py-6">
				<div className="mx-auto max-w-2xl space-y-4">
					<Skeleton className="h-6 w-40" />
					<Card padding="lg">
						<Skeleton className="h-4 w-32" />
						<Skeleton className="mt-2 h-7 w-56" />
						<Skeleton className="mt-6 h-40 w-full" />
					</Card>
				</div>
			</div>
		);
	}

	if (orderQuery.isError) {
		const error = orderQuery.error;
		const notFound = error instanceof ApiError && (error.code === 'NOT_FOUND' || error.status === 404);
		if (notFound) {
			return (
				<div className="container-page py-8 sm:py-12">
					<div className="mx-auto max-w-form">
						<EmptyState
							icon={<Search aria-hidden="true" className="h-5 w-5" strokeWidth={1.5} />}
							title="Pesanan tidak ditemukan"
							description="Token mungkin salah ketik atau sudah kedaluwarsa. Tempel ulang tautan pesananmu."
							action={
								<div className="w-full max-w-sm text-left">
									<TokenForm initialValue={token} submitLabel="Buka pesanan" />
								</div>
							}
						/>
						<div className="mt-4 text-center">
							<Link to="/lacak" className={buttonClass({ variant: 'ghost', size: 'sm' })}>
								<ArrowLeft aria-hidden="true" className="h-4 w-4" />
								Kembali ke halaman lacak
							</Link>
						</div>
					</div>
				</div>
			);
		}
		return (
			<div className="container-page py-8">
				<div className="mx-auto max-w-form">
					<EmptyState
						title="Status pesanan tidak bisa dimuat"
						description={
							error instanceof ApiError ? error.message : 'Periksa koneksi lalu coba lagi.'
						}
						action={
							<button
								type="button"
								onClick={() => void orderQuery.refetch()}
								className={buttonClass({ variant: 'secondary', size: 'sm' })}
							>
								<RefreshCw aria-hidden="true" className="h-4 w-4" />
								Coba lagi
							</button>
						}
					/>
				</div>
			</div>
		);
	}

	if (!order) return <PageLoading label="Memuat pesanan…" />;

	const meta = ORDER_STATUS_META[order.status];
	const refresh = () => {
		void orderQuery.refetch();
	};

	return (
		<div className="container-page py-5 sm:py-7">
			<div className="mx-auto max-w-2xl">
				<PageHeader
					title="Status pesanan"
					description="Simpan halaman ini untuk memeriksa pembayaran kapan saja."
					back={{ to: '/', label: 'Kembali ke katalog' }}
					actions={
						<button
							type="button"
							onClick={refresh}
							className={buttonClass({ variant: 'secondary', size: 'sm' })}
							aria-label="Muat ulang status pesanan"
						>
							<RefreshCw aria-hidden="true" className="h-4 w-4" />
							Muat ulang
						</button>
					}
				/>

				<p className="sr-only" aria-live="polite">
					Status pesanan: {meta.label}. {meta.hint}
				</p>

				<div className="space-y-4">
					<OrderIdentity order={order} />

					{order.status === 'MENUNGGU_PEMBAYARAN' ? (
						<PaymentPanel
							order={order}
							payment={order.payment}
							adminWa={store?.admin_wa_number ?? null}
							onChange={refresh}
						/>
					) : null}
					{order.status === 'MENUNGGU_VERIFIKASI' ? (
						<>
							<WaitingPanel order={order} />
							<p className="text-center text-xs text-text-muted">
								Diperbarui{' '}
								{formatWibTime(
									new Date(orderQuery.dataUpdatedAt || Date.now()).toISOString()
								)}{' '}
								WIB · diperiksa otomatis tiap 20 detik
							</p>
						</>
					) : null}
					{order.status === 'DIBAYAR' ? <PaidPanel order={order} /> : null}
					{order.status === 'DITOLAK' ? <RejectedPanel order={order} onChange={refresh} /> : null}
					{order.status === 'KEDALUWARSA' || order.status === 'DIBATALKAN' ? (
						<ClosedPanel order={order} />
					) : null}
				</div>
			</div>
		</div>
	);
}
