import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChartColumn, ClipboardList, Package, Settings, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatWibDateTime, todayWib } from '@koperasi/shared';
import type { AdminOrderSummaryDto } from '@koperasi/shared';
import { api } from '../../lib/api';
import { monthRange } from '../../lib/date-range';
import { queryKeys } from '../../lib/query';
import { buttonClass } from '../../components/ui/Button';
import { Card, CardHeader, MonoMeta } from '../../components/ui/Card';
import { EmptyState, ErrorState } from '../../components/ui/EmptyState';
import { Money } from '../../components/ui/Money';
import { PageHeader } from '../../components/ui/PageHeader';
import { Skeleton, TableSkeleton } from '../../components/ui/Skeleton';
import { Stat } from '../../components/ui/Stat';
import { StatusBadge } from '../../components/ui/StatusBadge';

function sortOldestFirst(items: AdminOrderSummaryDto[]): AdminOrderSummaryDto[] {
	return [...items].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

/** /admin — ringkasan hari ini & bulan ini, antrean verifikasi tertua, tautan cepat. */
export function DashboardPage() {
	const today = todayWib();
	const month = monthRange(today);

	const todayStats = useQuery({
		queryKey: queryKeys.adminStats(today, today),
		queryFn: () => api.stats({ from: today, to: today }),
		staleTime: 60_000
	});

	const monthStats = useQuery({
		queryKey: queryKeys.adminStats(month.from, month.to),
		queryFn: () => api.stats({ from: month.from, to: month.to }),
		staleTime: 60_000
	});

	const queue = useQuery({
		queryKey: queryKeys.adminOrders({ status: 'MENUNGGU_VERIFIKASI', limit: 50, page: 1 }),
		queryFn: () => api.adminOrders({ status: 'MENUNGGU_VERIFIKASI', limit: 50, page: 1 }),
		staleTime: 30_000
	});

	const queueItems = sortOldestFirst(queue.data?.items ?? []).slice(0, 5);
	const pendingTotal = monthStats.data?.kpi.pending_verification ?? queue.data?.total ?? 0;

	return (
		<div className="space-y-5">
			<PageHeader
				title="Dashboard"
				description="Ringkasan operasional koperasi hari ini."
				eyebrow={`WIB · ${today}`}
				actions={
					<Link
						to="/admin/pesanan?status=MENUNGGU_VERIFIKASI"
						className={buttonClass({ variant: 'primary', size: 'sm' })}
					>
						<ClipboardList aria-hidden="true" className="h-4 w-4" />
						Verifikasi pesanan
					</Link>
				}
			/>

			{pendingTotal > 0 ? (
				<Link
					to="/admin/pesanan?status=MENUNGGU_VERIFIKASI"
					className="flex items-center gap-3 rounded-card border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-text transition-colors hover:brightness-[0.99]"
				>
					<TriangleAlert
						aria-hidden="true"
						className="h-5 w-5 shrink-0 text-warning"
						strokeWidth={1.75}
					/>
					<span className="min-w-0 flex-1">
						<span className="font-semibold">{pendingTotal} bukti bayar menunggu verifikasi.</span>{' '}
						Semakin lama ditunda, semakin lama stok tertahan.
					</span>
					<ArrowRight
						aria-hidden="true"
						className="h-4 w-4 shrink-0 text-warning"
						strokeWidth={2}
					/>
				</Link>
			) : null}

			<section aria-labelledby="kpi-hari-ini">
				<h2 id="kpi-hari-ini" className="sr-only">
					Ringkasan hari ini
				</h2>
				{todayStats.isLoading || monthStats.isLoading ? (
					<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
						{Array.from({ length: 4 }, (_, index) => (
							<Card key={index} padding="lg">
								<Skeleton className="h-3 w-24" />
								<Skeleton className="mt-2 h-7 w-32" />
							</Card>
						))}
					</div>
				) : todayStats.isError || monthStats.isError ? (
					<ErrorState
						title="Statistik tidak bisa dimuat"
						message="Periksa koneksi lalu coba lagi."
						onRetry={() => {
							void todayStats.refetch();
							void monthStats.refetch();
						}}
					/>
				) : (
					<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
						<Stat
							label="Pendapatan hari ini"
							value={
								<Money amount={todayStats.data?.kpi.gross_revenue ?? 0} size="lg" strong />
							}
							hint={`${todayStats.data?.kpi.paid_orders ?? 0} pesanan lunas`}
						/>
						<Stat
							label="Pendapatan bulan ini"
							value={
								<Money amount={monthStats.data?.kpi.gross_revenue ?? 0} size="lg" strong />
							}
							hint={`${monthStats.data?.kpi.paid_orders ?? 0} pesanan lunas`}
						/>
						<Stat
							label="Perlu verifikasi"
							value={pendingTotal}
							hint="Bukti bayar menunggu dicek"
							icon={<ClipboardList aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />}
						/>
						<Stat
							label="Menunggu pembayaran"
							value={monthStats.data?.kpi.waiting_payment ?? 0}
							hint="Pesanan belum diunggah buktinya"
						/>
					</div>
				)}
			</section>

			<div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
				<Card padding="lg">
					<CardHeader
						title="Menunggu verifikasi"
						description="Antrean terlama di atas."
						action={
							<Link
								to="/admin/pesanan?status=MENUNGGU_VERIFIKASI"
								className={buttonClass({ variant: 'ghost', size: 'sm' })}
							>
								Lihat semua
							</Link>
						}
					/>
					<div className="mt-3">
						{queue.isLoading ? <TableSkeleton rows={3} columns={3} /> : null}
						{queue.isError ? (
							<ErrorState title="Antrean gagal dimuat" onRetry={() => void queue.refetch()} />
						) : null}
						{!queue.isLoading && !queue.isError && queueItems.length === 0 ? (
							<EmptyState
								title="Tidak ada antrean"
								description="Semua bukti bayar sudah dicek."
							/>
						) : null}
						{queueItems.length > 0 ? (
							<ul className="divide-y divide-border">
								{queueItems.map((order) => (
									<li key={order.id}>
										<Link
											to={`/admin/pesanan/${encodeURIComponent(order.id)}`}
											className="flex items-center justify-between gap-3 py-2.5 transition-colors hover:bg-surface-muted/60"
										>
											<div className="min-w-0">
												<p className="truncate font-mono text-xs font-semibold text-text">
													{order.id}
												</p>
												<p className="truncate text-sm text-text-muted">
													{order.customer_name} · {order.customer_class}
												</p>
												<p className="text-xs text-text-subtle">
													{formatWibDateTime(order.created_at)} WIB
												</p>
											</div>
											<div className="flex shrink-0 flex-col items-end gap-1">
												<Money amount={order.total_amount} size="sm" strong />
												<StatusBadge status={order.status} withDot={false} />
											</div>
										</Link>
									</li>
								))}
							</ul>
						) : null}
					</div>
				</Card>

				<Card padding="lg">
					<CardHeader title="Tautan cepat" />
					<div className="mt-3 grid gap-2">
						<QuickLink
							to="/admin/pesanan"
							icon={ClipboardList}
							label="Data pesanan"
							hint="Cari, filter, ekspor"
						/>
						<QuickLink
							to="/admin/produk"
							icon={Package}
							label="Produk"
							hint="Kelola stok & gambar"
						/>
						<QuickLink
							to="/admin/statistik"
							icon={ChartColumn}
							label="Statistik"
							hint="Pendapatan & produk terlaris"
						/>
						<QuickLink
							to="/admin/pengaturan"
							icon={Settings}
							label="Pengaturan"
							hint="Status toko, QRIS, password"
						/>
					</div>
				</Card>
			</div>

			{monthStats.data ? (
				<Card padding="lg">
					<CardHeader title="Ringkasan bulan ini" description={monthStats.data.range.label} />
					<div className="mt-3 grid gap-3 sm:grid-cols-3">
						<SummaryItem
							label="Rata-rata pembayaran"
							value={<Money amount={monthStats.data.kpi.average_order_value} strong />}
						/>
						<SummaryItem
							label="Item terjual"
							value={
								<span className="tabular text-xl font-bold">
									{monthStats.data.kpi.items_sold}
								</span>
							}
						/>
						<SummaryItem
							label="Pendapatan bersih"
							value={<Money amount={monthStats.data.kpi.net_revenue} strong />}
						/>
					</div>
					<MonoMeta className="mt-3">Tanpa fee gateway · hanya pesanan DIBAYAR</MonoMeta>
				</Card>
			) : null}
		</div>
	);
}

function QuickLink({
	to,
	icon: Icon,
	label,
	hint
}: {
	to: string;
	icon: typeof ClipboardList;
	label: string;
	hint: string;
}) {
	return (
		<Link
			to={to}
			className="flex items-center gap-3 rounded-control border border-border px-3 py-2.5 transition-colors hover:bg-surface-muted"
		>
			<Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-text-muted" strokeWidth={1.75} />
			<span className="min-w-0 flex-1">
				<span className="block text-sm font-medium text-text">{label}</span>
				<span className="block truncate text-xs text-text-muted">{hint}</span>
			</span>
			<ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-text-subtle" strokeWidth={2} />
		</Link>
	);
}

function SummaryItem({ label, value }: { label: string; value: ReactNode }) {
	return (
		<div>
			<p className="text-xs text-text-muted">{label}</p>
			<p className="mt-0.5 text-text">{value}</p>
		</div>
	);
}
