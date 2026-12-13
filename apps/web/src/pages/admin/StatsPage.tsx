import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
	Area,
	AreaChart,
	Bar,
	BarChart,
	CartesianGrid,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis
} from 'recharts';
import { ChartColumn, RefreshCw, TrendingUp } from 'lucide-react';
import {
	ORDER_STATUS_META,
	formatRupiah,
	formatRupiahCompact,
	formatWibDate,
	formatWibDateTime,
	formatWibTime,
	todayWib
} from '@koperasi/shared';
import { api } from '../../lib/api';
import { axisLabel, lastNDays, monthRange, yearRange } from '../../lib/date-range';
import { queryKeys } from '../../lib/query';
import { cn } from '../../lib/cn';
import { Card, CardHeader, MonoMeta } from '../../components/ui/Card';
import { EmptyState, ErrorState } from '../../components/ui/EmptyState';
import { Money } from '../../components/ui/Money';
import { PageHeader } from '../../components/ui/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton';
import { Stat } from '../../components/ui/Stat';
import { StatusBadge } from '../../components/ui/StatusBadge';

type RangePreset = '7d' | 'month' | 'year' | 'custom';

const PRESETS: readonly { id: RangePreset; label: string }[] = [
	{ id: '7d', label: '7 hari' },
	{ id: 'month', label: 'Bulan ini' },
	{ id: 'year', label: 'Tahun ini' },
	{ id: 'custom', label: 'Kustom' }
];

const compactNumber = (value: number): string =>
	new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

type ChartTooltipProps = {
	active?: boolean;
	payload?: { value?: number | string; dataKey?: string | number }[];
	label?: string | number;
};

function ChartTooltip({ active, payload, label }: ChartTooltipProps) {
	if (!active || !payload || payload.length === 0) return null;
	const point = payload[0];
	const isMoney = point?.dataKey === 'revenue';
	const value = typeof point?.value === 'number' ? point.value : Number(point?.value ?? 0);
	return (
		<div className="rounded-control bg-ink px-2.5 py-1.5 text-xs text-on-ink shadow-overlay">
			<p className="font-medium">{String(label ?? '')}</p>
			<p className="tabular font-bold">{isMoney ? formatRupiah(value) : `${value} pesanan`}</p>
		</div>
	);
}

/** /admin/statistik — KPI, grafik pendapatan/pesanan, top produk, distribusi status. */
export function StatsPage() {
	const today = todayWib();
	const [preset, setPreset] = useState<RangePreset>('7d');
	const [customFrom, setCustomFrom] = useState(lastNDays(30).from);
	const [customTo, setCustomTo] = useState(today);

	const range = useMemo(() => {
		if (preset === '7d') return lastNDays(7);
		if (preset === 'month') return monthRange();
		if (preset === 'year') return yearRange();
		return {
			from: customFrom > customTo ? customTo : customFrom,
			to: customFrom > customTo ? customFrom : customTo
		};
	}, [preset, customFrom, customTo]);

	const { data, dataUpdatedAt, isLoading, isError, refetch, isFetching } = useQuery({
		queryKey: queryKeys.adminStats(range.from, range.to),
		queryFn: () => api.stats({ from: range.from, to: range.to }),
		staleTime: 60_000
	});

	const series = data?.series ?? [];
	const hasSeries = series.some((point) => point.revenue > 0 || point.orders > 0);
	const maxStatus = Math.max(1, ...(data?.status_counts ?? []).map((item) => item.count));

	return (
		<div className="space-y-4">
			<PageHeader
				title="Statistik"
				description="Hanya pesanan DIBAYAR yang dihitung."
				eyebrow="Laporan · WIB"
				actions={
					<button
						type="button"
						onClick={() => void refetch()}
						className="inline-flex h-8 items-center gap-1.5 rounded-control border border-border-strong bg-surface px-3 text-xs font-medium text-text hover:bg-surface-muted"
					>
						<RefreshCw
							aria-hidden="true"
							className={isFetching ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'}
						/>
						Segarkan
					</button>
				}
			/>

			<div className="flex flex-wrap items-center gap-2">
				{PRESETS.map((item) => (
					<button
						key={item.id}
						type="button"
						aria-pressed={preset === item.id}
						onClick={() => setPreset(item.id)}
						className={cn(
							'h-8 rounded-full border px-3.5 text-sm font-medium transition-colors',
							preset === item.id
								? 'border-ink bg-ink text-on-ink'
								: 'border-border-strong bg-transparent text-text hover:bg-surface-muted'
						)}
					>
						{item.label}
					</button>
				))}
				{preset === 'custom' ? (
					<div className="flex flex-wrap items-center gap-2">
						<label htmlFor="stat-dari" className="sr-only">
							Dari tanggal
						</label>
						<input
							id="stat-dari"
							type="date"
							value={customFrom}
							max={customTo}
							onChange={(event) => setCustomFrom(event.target.value)}
							className="h-8 rounded-control border border-border-strong bg-surface px-2 text-sm"
						/>
						<span className="text-xs text-text-muted">s.d.</span>
						<label htmlFor="stat-sampai" className="sr-only">
							Sampai tanggal
						</label>
						<input
							id="stat-sampai"
							type="date"
							value={customTo}
							min={customFrom}
							onChange={(event) => setCustomTo(event.target.value)}
							className="h-8 rounded-control border border-border-strong bg-surface px-2 text-sm"
						/>
					</div>
				) : null}
				<MonoMeta className="ml-auto">
					{data?.range.label ?? `${formatWibDate(range.from)}–${formatWibDate(range.to)}`}
				</MonoMeta>
			</div>

			{isError ? (
				<ErrorState
					title="Statistik gagal dimuat"
					message="Periksa koneksi lalu coba lagi."
					onRetry={() => void refetch()}
				/>
			) : null}

			{isLoading ? (
				<div className="space-y-4">
					<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
						{Array.from({ length: 6 }, (_, index) => (
							<Card key={index} padding="lg">
								<Skeleton className="h-3 w-24" />
								<Skeleton className="mt-2 h-7 w-32" />
							</Card>
						))}
					</div>
					<Card padding="lg">
						<Skeleton className="h-56 w-full" />
					</Card>
				</div>
			) : null}

			{data && !isLoading ? (
				<>
					<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
						<Stat
							label="Pendapatan"
							value={<Money amount={data.kpi.gross_revenue} size="lg" strong />}
							hint="Termasuk kode unik"
						/>
						<Stat label="Pesanan lunas" value={data.kpi.paid_orders} hint="Status DIBAYAR" />
						<Stat label="Item terjual" value={data.kpi.items_sold} hint="Total unit barang" />
						<Stat
							label="Rata-rata pembayaran"
							value={<Money amount={data.kpi.average_order_value} size="lg" strong />}
							hint="Per pesanan lunas"
						/>
						<Stat
							label="Perlu verifikasi"
							value={data.kpi.pending_verification}
							hint="Antrean saat ini, semua tanggal"
						/>
						<Stat
							label="Menunggu pembayaran"
							value={data.kpi.waiting_payment}
							hint="Antrean saat ini, semua tanggal"
						/>
					</div>

					<div className="grid gap-4 xl:grid-cols-2">
						<Card padding="lg">
							<CardHeader
								title="Pendapatan"
								description={`${data.range.label} · WIB`}
								action={<MonoMeta>Rupiah</MonoMeta>}
							/>
							<div className="mt-3 h-56 w-full">
								{hasSeries ? (
									<ResponsiveContainer width="100%" height="100%">
										<AreaChart
											data={series}
											margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
										>
											<defs>
												<linearGradient id="revenue-fill" x1="0" y1="0" x2="0" y2="1">
													<stop
														offset="0%"
														stopColor="var(--color-primary)"
														stopOpacity={0.22}
													/>
													<stop
														offset="100%"
														stopColor="var(--color-primary)"
														stopOpacity={0.02}
													/>
												</linearGradient>
											</defs>
											<CartesianGrid
												vertical={false}
												stroke="var(--color-border)"
												strokeDasharray="3 3"
											/>
											<XAxis
												dataKey="date"
												tickFormatter={axisLabel}
												axisLine={false}
												tickLine={false}
												tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
												minTickGap={16}
											/>
											<YAxis
												axisLine={false}
												tickLine={false}
												width={54}
												tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
												tickFormatter={formatRupiahCompact}
											/>
											<Tooltip
												content={<ChartTooltip />}
												cursor={{ stroke: 'var(--color-border-strong)' }}
											/>
											<Area
												type="monotone"
												dataKey="revenue"
												stroke="var(--color-primary)"
												strokeWidth={2}
												fill="url(#revenue-fill)"
												activeDot={{ r: 4, fill: 'var(--color-primary)' }}
											/>
										</AreaChart>
									</ResponsiveContainer>
								) : (
									<div className="grid h-full place-items-center">
										<EmptyState
											title="Belum ada data"
											description="Tidak ada pendapatan pada periode ini."
											className="w-full border-0"
										/>
									</div>
								)}
							</div>
						</Card>

						<Card padding="lg">
							<CardHeader
								title="Jumlah pesanan"
								description={`${data.range.label} · WIB`}
								action={<MonoMeta>Pesanan</MonoMeta>}
							/>
							<div className="mt-3 h-56 w-full">
								{hasSeries ? (
									<ResponsiveContainer width="100%" height="100%">
										<BarChart
											data={series}
											margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
										>
											<CartesianGrid
												vertical={false}
												stroke="var(--color-border)"
												strokeDasharray="3 3"
											/>
											<XAxis
												dataKey="date"
												tickFormatter={axisLabel}
												axisLine={false}
												tickLine={false}
												tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
												minTickGap={16}
											/>
											<YAxis
												axisLine={false}
												tickLine={false}
												width={36}
												allowDecimals={false}
												tick={{ fill: 'var(--color-text-muted)', fontSize: 11 }}
												tickFormatter={compactNumber}
											/>
											<Tooltip
												content={<ChartTooltip />}
												cursor={{ fill: 'var(--color-surface-muted)' }}
											/>
											<Bar
												dataKey="orders"
												fill="var(--color-primary)"
												radius={[6, 6, 0, 0]}
												maxBarSize={28}
											/>
										</BarChart>
									</ResponsiveContainer>
								) : (
									<div className="grid h-full place-items-center">
										<EmptyState
											title="Belum ada pesanan"
											description="Tidak ada pesanan lunas pada periode ini."
											className="w-full border-0"
										/>
									</div>
								)}
							</div>
						</Card>
					</div>

					<div className="grid gap-4 xl:grid-cols-2">
						<Card padding="lg">
							<CardHeader
								title="Produk terlaris"
								description="Berdasarkan jumlah unit terjual."
							/>
							{data.top_products.length === 0 ? (
								<EmptyState
									title="Belum ada data penjualan"
									description="Belum ada produk terjual pada periode ini."
									className="mt-3"
								/>
							) : (
								<ul className="mt-3 space-y-2">
									{data.top_products.map((product, index) => {
										const maxQuantity = data.top_products[0]?.quantity || 1;
										return (
											<li
												key={product.product_code}
												className="flex items-center gap-3"
											>
												<span className="tabular grid h-6 w-6 shrink-0 place-items-center rounded-full bg-surface-muted text-xs font-semibold text-text-muted">
													{index + 1}
												</span>
												<div className="min-w-0 flex-1">
													<div className="flex items-baseline justify-between gap-2">
														<p className="truncate text-sm font-medium text-text">
															{product.product_name}
														</p>
														<Money amount={product.revenue} size="xs" muted />
													</div>
													<div className="mt-1 flex items-center gap-2">
														<div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
															<div
																className="h-full rounded-full bg-primary"
																style={{
																	width: `${Math.max(6, (product.quantity / maxQuantity) * 100)}%`
																}}
															/>
														</div>
														<span className="tabular text-xs text-text-muted">
															{product.quantity} item
														</span>
													</div>
												</div>
											</li>
										);
									})}
								</ul>
							)}
						</Card>

						<Card padding="lg">
							<CardHeader
								title="Distribusi status"
								description="Semua pesanan pada periode ini."
							/>
							{data.status_counts.length === 0 ? (
								<EmptyState
									title="Belum ada data"
									description="Belum ada pesanan pada periode ini."
									className="mt-3"
								/>
							) : (
								<ul className="mt-3 space-y-2.5">
									{data.status_counts.map((item) => {
										const meta = ORDER_STATUS_META[item.status];
										return (
											<li key={item.status}>
												<div className="flex items-center justify-between gap-2">
													<StatusBadge status={item.status} withDot={false} />
													<span className="tabular text-sm font-medium text-text">
														{item.count}
													</span>
												</div>
												<div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-muted">
													<div
														className="h-full rounded-full bg-primary"
														style={{
															width: `${Math.max(4, (item.count / maxStatus) * 100)}%`
														}}
														title={meta.hint}
													/>
												</div>
											</li>
										);
									})}
								</ul>
							)}
						</Card>
					</div>

					<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
						<span className="inline-flex items-center gap-1">
							<ChartColumn aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
							Diperbarui {formatWibTime(
								new Date(dataUpdatedAt || Date.now()).toISOString()
							)}{' '}
							WIB
						</span>
						<span className="inline-flex items-center gap-1">
							<TrendingUp aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
							Tidak ada fee gateway: pendapatan kotor = bersih
						</span>
						<span>
							Data terakhir:{' '}
							{formatWibDateTime(new Date(dataUpdatedAt || Date.now()).toISOString())} WIB
						</span>
					</div>
				</>
			) : null}
		</div>
	);
}
