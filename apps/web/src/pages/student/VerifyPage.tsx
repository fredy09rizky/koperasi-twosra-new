import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ORDER_STATUS_META, formatWibDate, formatWibDateTime } from '@koperasi/shared';
import { api } from '../../lib/api';
import { queryKeys } from '../../lib/query';
import { buttonClass } from '../../components/ui/Button';
import { Card, MonoMeta, Perforation, ReceiptRow } from '../../components/ui/Card';
import { Money } from '../../components/ui/Money';
import { PageLoading } from '../../components/ui/PageLoading';
import { PickupBadge, StatusBadge } from '../../components/ui/StatusBadge';

/**
 * /verifikasi/:token — halaman publik untuk petugas.
 * Read-only, tanpa nomor WhatsApp pembeli, dan tanpa token lain.
 */
export function VerifyPage() {
	const { token = '' } = useParams<{ token: string }>();
	const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
		queryKey: queryKeys.verify(token),
		queryFn: () => api.verifyOrder(token),
		enabled: token.length > 0,
		staleTime: 30_000,
		retry: false
	});

	const refresh = () => void refetch();

	return (
		<div className="min-h-dvh bg-bg px-4 py-6 sm:py-10">
			<div className="mx-auto w-full max-w-xl">
				<div className="mb-4 flex items-center justify-between gap-3">
					<Link to="/" className="flex items-center gap-2">
						<img
							src="/images/logo-img.png"
							alt=""
							width={28}
							height={28}
							className="h-7 w-7 object-contain"
						/>
						<span className="font-display text-sm font-bold text-text">Koperasi TWOSRA</span>
					</Link>
					<button
						type="button"
						onClick={refresh}
						className={buttonClass({ variant: 'secondary', size: 'sm' })}
						aria-label="Periksa ulang transaksi"
					>
						<RefreshCw
							aria-hidden="true"
							className={isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
						/>
						Coba lagi
					</button>
				</div>

				<p className="sr-only" aria-live="polite">
					{isLoading
						? 'Memeriksa data transaksi…'
						: isError
							? 'Transaksi tidak valid.'
							: 'Hasil verifikasi siap.'}
				</p>

				{isLoading ? <PageLoading label="Memeriksa data transaksi…" /> : null}

				{isError ? (
					<Card padding="lg">
						<div className="flex items-start gap-3">
							<span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-danger-soft text-danger">
								<ShieldAlert aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
							</span>
							<div>
								<h1 className="font-display text-xl font-bold text-text">
									Transaksi tidak valid
								</h1>
								<p className="mt-1 text-sm text-text-muted">
									{error instanceof Error
										? error.message
										: 'Tautan verifikasi tidak dikenal.'}
								</p>
							</div>
						</div>
						<Perforation />
						<div className="rounded-control bg-danger-soft p-3 text-sm text-text">
							<p className="font-semibold text-danger">Untuk penjaga koperasi</p>
							<ul className="mt-1 list-disc space-y-0.5 pl-4 text-text-muted">
								<li>Jangan serahkan barang bila data tidak bisa diverifikasi.</li>
								<li>Minta siswa menunjukkan struk PDF atau halaman status pesanan.</li>
								<li>Periksa ulang tautan; token bisa salah salin.</li>
							</ul>
						</div>
						<div className="mt-4 flex flex-wrap gap-2">
							<Link to="/" className={buttonClass({ variant: 'primary' })}>
								Kembali ke beranda
							</Link>
							<Link to="/lacak" className={buttonClass({ variant: 'secondary' })}>
								Lacak pesanan
							</Link>
						</div>
					</Card>
				) : null}

				{data && !data.valid ? (
					<Card padding="lg">
						<div className="flex items-start gap-3">
							<span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-danger-soft text-danger">
								<ShieldAlert aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
							</span>
							<div>
								<h1 className="font-display text-xl font-bold text-text">
									Transaksi ditolak
								</h1>
								<p className="mt-1 text-sm text-text-muted">
									Data pesanan {data.order_id} tidak dapat diverifikasi. Jangan serahkan
									barang sebelum pembayaran lunas.
								</p>
							</div>
						</div>
						<div className="mt-4">
							<Link to="/" className={buttonClass({ variant: 'primary' })}>
								Kembali ke beranda
							</Link>
						</div>
					</Card>
				) : null}

				{data && data.valid ? (
					<Card padding="lg" className="animate-fade-in">
						<div className="flex items-start justify-between gap-3">
							<div>
								<MonoMeta>Verifikasi transaksi</MonoMeta>
								<h1 className="mt-1 font-display text-xl font-bold text-text">
									Transaksi sah
								</h1>
								<p className="mt-0.5 break-all font-mono text-sm font-semibold text-text">
									{data.order_id}
								</p>
							</div>
							<span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
								<BadgeCheck aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
								Terverifikasi
							</span>
						</div>

						<Perforation />

						<dl className="grid grid-cols-2 gap-3 text-sm">
							<div className="col-span-2">
								<dt className="text-xs text-text-muted">Pemesan</dt>
								<dd className="font-medium text-text">
									{data.customer_name} · {data.customer_class}
								</dd>
							</div>
							<div>
								<dt className="text-xs text-text-muted">Status bayar</dt>
								<dd className="mt-0.5">
									<StatusBadge status={data.status} />
								</dd>
							</div>
							<div>
								<dt className="text-xs text-text-muted">Status ambil</dt>
								<dd className="mt-0.5">
									<PickupBadge pickup={data.pickup_status} />
								</dd>
							</div>
							<div>
								<dt className="text-xs text-text-muted">Dibuat</dt>
								<dd className="text-text">{formatWibDateTime(data.created_at)} WIB</dd>
							</div>
							<div>
								<dt className="text-xs text-text-muted">Dibayar</dt>
								<dd className="text-text">
									{data.paid_at ? `${formatWibDateTime(data.paid_at)} WIB` : '-'}
								</dd>
							</div>
							<div className="col-span-2">
								<dt className="text-xs text-text-muted">Diambil</dt>
								<dd className="text-text">
									{data.picked_up_at
										? `${formatWibDateTime(data.picked_up_at)} WIB`
										: 'Belum diambil'}
								</dd>
							</div>
						</dl>

						<Perforation />

						<MonoMeta className="mb-2">Barang</MonoMeta>
						{data.items.length === 0 ? (
							<p className="text-sm text-text-muted">Tidak ada data rincian barang.</p>
						) : (
							<ul className="divide-y divide-border">
								{data.items.map((item) => (
									<li
										key={`${item.product_code}-${item.product_name}`}
										className="flex justify-between gap-3 py-2 text-sm"
									>
										<span className="min-w-0 text-text">
											{item.product_name}{' '}
											<span className="text-text-muted">×{item.quantity}</span>
										</span>
										<Money amount={item.line_total} size="sm" />
									</li>
								))}
							</ul>
						)}

						<div className="mt-3 border-t border-border pt-3">
							<ReceiptRow label="Total dibayar" emphasis>
								<Money amount={data.total_amount} size="md" mono strong />
							</ReceiptRow>
						</div>

						<Perforation />

						<div className="flex items-start gap-2 text-xs text-text-muted">
							<ShieldCheck
								aria-hidden="true"
								className="mt-0.5 h-4 w-4 shrink-0 text-success"
								strokeWidth={1.75}
							/>
							<p>
								Data ini berasal langsung dari sistem koperasi. Status pengambilan hanya
								berubah setelah admin menandainya. Diperiksa{' '}
								{formatWibDate(new Date().toISOString())}.
							</p>
						</div>
					</Card>
				) : null}

				<p className="mt-4 text-center text-xs text-text-muted">
					{/* Status pesanan lain tetap ditampilkan lewat badge di atas. */}
					{data
						? ORDER_STATUS_META[data.status].hint
						: 'Halaman ini hanya untuk memeriksa keaslian pesanan.'}
				</p>
			</div>
		</div>
	);
}
