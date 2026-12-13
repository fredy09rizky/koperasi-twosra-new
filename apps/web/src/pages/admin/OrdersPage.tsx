import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { Download, FileText, Filter, RefreshCw, RotateCcw, Search } from 'lucide-react';
import {
	LIMITS,
	ORDER_STATUSES,
	ORDER_STATUS_META,
	formatWibDate,
	formatWibDateTime,
	formatWaNumber,
	todayWib
} from '@koperasi/shared';
import type { AdminOrderSummaryDto } from '@koperasi/shared';
import { ApiError, api, downloadAdminOrdersCsv } from '../../lib/api';
import { lastNDays } from '../../lib/date-range';
import { downloadAdminReportPdf } from '../../lib/pdf';
import { queryKeys } from '../../lib/query';
import { useDebounced } from '../../lib/use-debounced';
import { useToast } from '../../lib/toast';
import { Button, buttonClass } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState, ErrorState } from '../../components/ui/EmptyState';
import { Money } from '../../components/ui/Money';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { TableSkeleton } from '../../components/ui/Skeleton';
import { PickupBadge, StatusBadge } from '../../components/ui/StatusBadge';
import { Table, TBody, TD, TH, THead, TR } from '../../components/ui/Table';
import { Tabs } from '../../components/ui/Tabs';
import { Badge } from '../../components/ui/Badge';

const LIMIT = LIMITS.PAGE_SIZE_DEFAULT;
/** Batas aman jumlah halaman saat menyusun laporan PDF (100 baris per halaman). */
const MAX_REPORT_PAGES = 50;

/** Dilempar bila rentang laporan melebihi batas aman; laporan parsial tidak diunduh. */
class ReportRangeTooLargeError extends Error {
	readonly pages: number;
	constructor(pages: number) {
		super('Rentang laporan terlalu besar');
		this.name = 'ReportRangeTooLargeError';
		this.pages = pages;
	}
}

const STATUS_TABS = [
	{ id: 'ALL', label: 'Semua' },
	...ORDER_STATUSES.map((status) => ({ id: status, label: ORDER_STATUS_META[status].label }))
];

/** /admin/pesanan — filter status + pencarian + rentang tanggal, tabel dari server. */
export function OrdersPage() {
	const [searchParams, setSearchParams] = useSearchParams();
	const toast = useToast();

	const initialStatus = searchParams.get('status');
	const status =
		initialStatus && (ORDER_STATUSES as readonly string[]).includes(initialStatus)
			? initialStatus
			: 'ALL';

	const [search, setSearch] = useState('');
	const debouncedSearch = useDebounced(search, 300);
	const [from, setFrom] = useState('');
	const [to, setTo] = useState('');
	const [page, setPage] = useState(1);

	const params = { status, search: debouncedSearch, from, to, page, limit: LIMIT };

	const { data, isLoading, isError, isFetching, refetch } = useQuery({
		queryKey: queryKeys.adminOrders(params),
		queryFn: () => api.adminOrders(params),
		staleTime: 20_000,
		placeholderData: keepPreviousData
	});

	useEffect(() => {
		setPage(1);
	}, [status, debouncedSearch, from, to]);

	const changeStatus = (next: string) => {
		const nextParams = new URLSearchParams(searchParams);
		if (next === 'ALL') nextParams.delete('status');
		else nextParams.set('status', next);
		setSearchParams(nextParams, { replace: true });
	};

	const resetFilters = () => {
		setSearch('');
		setFrom('');
		setTo('');
		setPage(1);
		changeStatus('ALL');
	};

	const hasFilter = search.trim().length > 0 || from.length > 0 || to.length > 0 || status !== 'ALL';
	const reportRange = { from: from || lastNDays(30).from, to: to || todayWib() };

	const pdfMutation = useMutation({
		mutationFn: async () => {
			// Ambil SEMUA halaman agar total & jumlah transaksi pada PDF tidak terpotong.
			const base = {
				status: 'DIBAYAR',
				from: reportRange.from,
				to: reportRange.to,
				limit: LIMITS.PAGE_SIZE_MAX
			};
			const first = await api.adminOrders({ ...base, page: 1 });
			if (first.total_pages > MAX_REPORT_PAGES) {
				throw new ReportRangeTooLargeError(first.total_pages);
			}
			const orders: AdminOrderSummaryDto[] = [...first.items];
			for (let page = 2; page <= first.total_pages; page += 1) {
				const next = await api.adminOrders({ ...base, page });
				orders.push(...next.items);
			}
			if (orders.length === 0) return 0;
			await downloadAdminReportPdf(orders, reportRange);
			return orders.length;
		},
		onSuccess: (count) => {
			if (count === 0) {
				toast.warning('Tidak ada transaksi lunas di rentang ini');
				return;
			}
			toast.success(`Laporan ${count} transaksi diunduh`);
		},
		onError: (error) => {
			if (error instanceof ReportRangeTooLargeError) {
				toast.warning(
					`Rentang ini memuat ${error.pages.toLocaleString('id-ID')} halaman (maks. ${MAX_REPORT_PAGES}). Persempit rentang tanggal.`
				);
				return;
			}
			toast.error(error instanceof ApiError ? error.message : 'Gagal membuat laporan PDF');
		}
	});

	const csvMutation = useMutation({
		// Kirim rentang hanya bila admin mengisinya; tanpa filter, ekspor memuat semua.
		mutationFn: () => downloadAdminOrdersCsv({ from: from || undefined, to: to || undefined }),
		onSuccess: () => toast.success('CSV pesanan lunas diunduh'),
		onError: (error) => toast.error(error instanceof ApiError ? error.message : 'Gagal mengunduh CSV')
	});

	const items = data?.items ?? [];

	return (
		<div className="space-y-4">
			<PageHeader
				title="Data pesanan"
				description="Semua pesanan masuk, terbaru di atas."
				eyebrow="Transaksi"
				actions={
					<>
						<Button
							variant="secondary"
							size="sm"
							onClick={() => void refetch()}
							icon={
								<RefreshCw
									className={isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
									aria-hidden="true"
								/>
							}
						>
							Segarkan
						</Button>
						<Button
							variant="secondary"
							size="sm"
							loading={csvMutation.isPending}
							loadingLabel="Menyiapkan"
							onClick={() => csvMutation.mutate()}
						>
							<Download aria-hidden="true" className="h-4 w-4" />
							CSV
						</Button>
						<Button
							variant="primary"
							size="sm"
							loading={pdfMutation.isPending}
							loadingLabel="Menyiapkan"
							onClick={() => pdfMutation.mutate()}
							icon={<FileText aria-hidden="true" className="h-4 w-4" />}
						>
							Laporan PDF
						</Button>
					</>
				}
			/>

			<Tabs
				items={STATUS_TABS}
				value={status}
				onChange={changeStatus}
				ariaLabel="Filter status pesanan"
				variant="filter"
			/>

			<Card padding="md">
				<div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px_150px_auto] sm:items-end">
					<div>
						<label
							htmlFor="cari-pesanan"
							className="mb-1 block text-xs font-medium text-text-muted"
						>
							Cari pesanan
						</label>
						<div className="relative">
							<Search
								aria-hidden="true"
								className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
								strokeWidth={1.75}
							/>
							<input
								id="cari-pesanan"
								type="search"
								value={search}
								onChange={(event) => setSearch(event.target.value)}
								placeholder="ID, nama, atau WhatsApp"
								className="h-10 w-full rounded-control border border-border-strong bg-surface pl-9 pr-3 text-md text-text placeholder:text-text-subtle focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:text-sm"
							/>
						</div>
					</div>
					<div>
						<label
							htmlFor="dari-tanggal"
							className="mb-1 block text-xs font-medium text-text-muted"
						>
							Dari tanggal
						</label>
						<input
							id="dari-tanggal"
							type="date"
							value={from}
							max={to || undefined}
							onChange={(event) => setFrom(event.target.value)}
							className="h-10 w-full rounded-control border border-border-strong bg-surface px-2.5 text-sm text-text focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
						/>
					</div>
					<div>
						<label
							htmlFor="sampai-tanggal"
							className="mb-1 block text-xs font-medium text-text-muted"
						>
							Sampai
						</label>
						<input
							id="sampai-tanggal"
							type="date"
							value={to}
							min={from || undefined}
							onChange={(event) => setTo(event.target.value)}
							className="h-10 w-full rounded-control border border-border-strong bg-surface px-2.5 text-sm text-text focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
						/>
					</div>
					<Button
						variant="ghost"
						onClick={resetFilters}
						disabled={!hasFilter}
						icon={<RotateCcw aria-hidden="true" className="h-4 w-4" />}
					>
						Reset
					</Button>
				</div>
				<p className="mt-2 flex items-center gap-1.5 text-xs text-text-muted">
					<Filter aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
					CSV &amp; laporan PDF mengikuti rentang tanggal terpilih; tanpa tanggal, CSV memuat semua
					pesanan lunas.
				</p>
			</Card>

			{isLoading ? <TableSkeleton rows={6} columns={6} /> : null}

			{isError ? (
				<ErrorState
					title="Daftar pesanan gagal dimuat"
					message="Periksa koneksi lalu coba lagi."
					onRetry={() => void refetch()}
				/>
			) : null}

			{!isLoading && !isError && items.length === 0 ? (
				<EmptyState
					title={hasFilter ? 'Tidak ada pesanan yang cocok' : 'Belum ada pesanan'}
					description={
						hasFilter
							? 'Ubah atau reset filter untuk melihat pesanan lain.'
							: 'Pesanan siswa akan muncul di sini setelah dibuat.'
					}
					action={
						hasFilter ? (
							<Button variant="secondary" size="sm" onClick={resetFilters}>
								Reset filter
							</Button>
						) : null
					}
				/>
			) : null}

			{items.length > 0 ? (
				<>
					{/* Desktop: tabel */}
					<div className="hidden md:block">
						<Table
							caption="Daftar pesanan"
							className={isFetching ? 'opacity-70 transition-opacity' : undefined}
						>
							<THead>
								<TR>
									<TH>Waktu</TH>
									<TH>ID pesanan</TH>
									<TH>Pemesan</TH>
									<TH align="right">Total</TH>
									<TH>Status</TH>
									<TH>Bukti</TH>
									<TH align="right">Aksi</TH>
								</TR>
							</THead>
							<TBody>
								{items.map((order) => (
									<TR key={order.id} interactive>
										<TD>
											<span className="whitespace-nowrap text-sm text-text">
												{formatWibDateTime(order.created_at)}
											</span>
											<span className="block text-xs text-text-muted">WIB</span>
										</TD>
										<TD>
											<Link
												to={`/admin/pesanan/${encodeURIComponent(order.id)}`}
												className="font-mono text-xs font-semibold text-primary-text hover:underline"
											>
												{order.id}
											</Link>
										</TD>
										<TD>
											<span className="block text-sm font-medium text-text">
												{order.customer_name}
											</span>
											<span className="block text-xs text-text-muted">
												{order.customer_class} · {formatWaNumber(order.wa_number)}
											</span>
										</TD>
										<TD align="right">
											<Money amount={order.total_amount} size="sm" strong />
											<span className="block text-xs text-text-muted">
												Ambil {formatWibDate(order.pickup_date)} ·{' '}
												{order.pickup_slot_label}
											</span>
										</TD>
										<TD>
											<StatusBadge status={order.status} />
											{order.status === 'DIBAYAR' ? (
												<PickupBadge pickup={order.pickup_status} className="mt-1" />
											) : null}
										</TD>
										<TD>
											{order.has_proof ? (
												<Badge tone="info">Ada bukti</Badge>
											) : (
												<Badge tone="neutral">Belum</Badge>
											)}
										</TD>
										<TD align="right">
											<Link
												to={`/admin/pesanan/${encodeURIComponent(order.id)}`}
												className={buttonClass({ variant: 'secondary', size: 'sm' })}
											>
												Detail
											</Link>
										</TD>
									</TR>
								))}
							</TBody>
						</Table>
					</div>

					{/* Mobile: kartu bertumpuk */}
					<ul className="space-y-2 md:hidden">
						{items.map((order) => (
							<li key={order.id}>
								<OrderCard order={order} />
							</li>
						))}
					</ul>

					{data ? (
						<Pagination
							page={data.page}
							totalPages={data.total_pages}
							total={data.total}
							limit={data.limit}
							onPageChange={setPage}
						/>
					) : null}
				</>
			) : null}
		</div>
	);
}

function OrderCard({ order }: { order: AdminOrderSummaryDto }) {
	return (
		<Link
			to={`/admin/pesanan/${encodeURIComponent(order.id)}`}
			className="block rounded-card border border-border bg-surface p-3 transition-colors hover:bg-surface-muted/50"
		>
			<div className="flex items-start justify-between gap-2">
				<div className="min-w-0">
					<p className="break-all font-mono text-xs font-semibold text-text">{order.id}</p>
					<p className="mt-0.5 text-sm font-medium text-text">{order.customer_name}</p>
					<p className="text-xs text-text-muted">{order.customer_class}</p>
				</div>
				<Money amount={order.total_amount} size="sm" strong />
			</div>
			<div className="mt-2 flex flex-wrap items-center gap-1.5">
				<StatusBadge status={order.status} />
				{order.status === 'DIBAYAR' ? <PickupBadge pickup={order.pickup_status} /> : null}
				{order.has_proof ? <Badge tone="info">Ada bukti</Badge> : null}
			</div>
			<p className="mt-2 text-xs text-text-muted">
				{formatWibDateTime(order.created_at)} WIB · ambil {order.pickup_slot_label}
			</p>
		</Link>
	);
}
