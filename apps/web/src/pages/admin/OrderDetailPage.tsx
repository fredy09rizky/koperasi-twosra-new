import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
	ArrowLeft,
	CircleCheck,
	ExternalLink,
	MessageCircle,
	RefreshCw,
	ShieldCheck,
	TriangleAlert,
	ZoomIn
} from 'lucide-react';
import {
	ORDER_STATUS_META,
	formatWaNumber,
	formatWibDate,
	formatWibDateTime,
	normalizeWaNumber
} from '@koperasi/shared';
import { ApiError, api, urls } from '../../lib/api';
import { queryKeys } from '../../lib/query';
import { useToast } from '../../lib/toast';
import { Alert } from '../../components/ui/Alert';
import { buttonClass } from '../../components/ui/Button';
import { Card, CardHeader, MonoMeta, Perforation, ReceiptRow } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Money } from '../../components/ui/Money';
import { PageHeader } from '../../components/ui/PageHeader';
import { PageLoading } from '../../components/ui/PageLoading';
import { PickupBadge, StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';
import { Tabs } from '../../components/ui/Tabs';
import { ApproveForm, PickupAction, RejectForm } from '../../components/admin/OrderReviewForms';

/**
 * /admin/pesanan/:id — identitas, rincian, bukti bayar, aksi verifikasi,
 * dan riwayat review. Semua aksi memakai endpoint approve/reject/pickup (CAS di server).
 */
export function OrderDetailPage() {
	const { id = '' } = useParams<{ id: string }>();
	const toast = useToast();
	const [proofOpen, setProofOpen] = useState(false);
	const [actionTab, setActionTab] = useState<'approve' | 'reject'>('approve');

	const {
		data: order,
		isLoading,
		isError,
		error,
		refetch,
		isFetching
	} = useQuery({
		queryKey: queryKeys.adminOrder(id),
		queryFn: () => api.adminOrder(id),
		enabled: id.length > 0,
		staleTime: 10_000
	});

	if (isLoading) return <PageLoading label="Memuat detail pesanan…" />;

	if (isError) {
		const notFound = error instanceof ApiError && (error.code === 'NOT_FOUND' || error.status === 404);
		return (
			<div className="mx-auto max-w-xl py-8">
				<EmptyState
					title={notFound ? 'Pesanan tidak ditemukan' : 'Detail pesanan gagal dimuat'}
					description={
						notFound
							? 'ID pesanan mungkin salah atau sudah dihapus.'
							: 'Periksa koneksi lalu coba lagi.'
					}
					action={
						<>
							<Link
								to="/admin/pesanan"
								className={buttonClass({ variant: 'secondary', size: 'sm' })}
							>
								<ArrowLeft aria-hidden="true" className="h-4 w-4" />
								Kembali ke daftar
							</Link>
							{!notFound ? (
								<button
									type="button"
									onClick={() => void refetch()}
									className={buttonClass({ variant: 'primary', size: 'sm' })}
								>
									<RefreshCw aria-hidden="true" className="h-4 w-4" />
									Coba lagi
								</button>
							) : null}
						</>
					}
				/>
			</div>
		);
	}

	if (!order) return <PageLoading label="Memuat detail pesanan…" />;

	const meta = ORDER_STATUS_META[order.status];
	const waNumber = normalizeWaNumber(order.wa_number);
	const waHref = /^08\d{7,12}$/.test(waNumber)
		? `https://wa.me/${waNumber.replace(/^0/, '62')}?text=${encodeURIComponent(
				`Halo ${order.customer_name}, kami dari Koperasi TWOSRA soal pesanan ${order.id}.`
			)}`
		: null;
	const canReview = order.status === 'MENUNGGU_VERIFIKASI';
	const canPickup = order.status === 'DIBAYAR' && order.pickup_status === 'BELUM_DIAMBIL';

	return (
		<div className="space-y-4">
			<PageHeader
				title={order.id}
				eyebrow="Detail pesanan"
				back={{ to: '/admin/pesanan', label: 'Data pesanan' }}
				description={`${order.customer_name} · ${order.customer_class} · dibuat ${formatWibDateTime(order.created_at)} WIB`}
				actions={
					<>
						<StatusBadge status={order.status} />
						<button
							type="button"
							onClick={() => {
								void refetch();
								toast.info('Memuat ulang pesanan');
							}}
							className={buttonClass({ variant: 'secondary', size: 'sm' })}
						>
							<RefreshCw
								aria-hidden="true"
								className={isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
							/>
							Segarkan
						</button>
					</>
				}
			/>

			<div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
				<div className="space-y-4">
					<Card padding="lg">
						<CardHeader
							title="Data pemesan"
							action={
								waHref ? (
									<a
										href={waHref}
										target="_blank"
										rel="noopener noreferrer"
										className={buttonClass({ variant: 'secondary', size: 'sm' })}
									>
										<MessageCircle aria-hidden="true" className="h-4 w-4" />
										WhatsApp
									</a>
								) : null
							}
						/>
						<dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
							<Detail label="Nama">{order.customer_name}</Detail>
							<Detail label="Kelas">{order.customer_class}</Detail>
							<Detail label="WhatsApp">{formatWaNumber(order.wa_number)}</Detail>
							<Detail label="Jadwal ambil">
								{formatWibDate(order.pickup_date)} · {order.pickup_slot_label} (
								{order.pickup_slot_time})
							</Detail>
							<Detail label="Dibuat">{formatWibDateTime(order.created_at)} WIB</Detail>
							<Detail label="Kedaluwarsa">{formatWibDateTime(order.expires_at)} WIB</Detail>
							<Detail label="Dibayar">
								{order.paid_at ? `${formatWibDateTime(order.paid_at)} WIB` : '-'}
							</Detail>
							<Detail label="Diambil">
								<span className="flex flex-wrap items-center gap-2">
									{order.picked_up_at
										? `${formatWibDateTime(order.picked_up_at)} WIB`
										: '-'}
									{order.status === 'DIBAYAR' ? (
										<PickupBadge pickup={order.pickup_status} />
									) : null}
								</span>
							</Detail>
						</dl>
						{order.rejection_reason ? (
							<Alert tone="danger" className="mt-3" title="Alasan penolakan terakhir">
								{order.rejection_reason}
							</Alert>
						) : null}
					</Card>

					<Card padding="lg">
						<CardHeader
							title="Rincian barang"
							description={`${order.items.length} jenis barang`}
						/>
						<ul className="mt-3 divide-y divide-border">
							{order.items.map((item) => (
								<li
									key={`${item.product_code}-${item.product_name}`}
									className="flex items-start justify-between gap-3 py-2.5 text-sm"
								>
									<div className="min-w-0">
										<p className="font-medium text-text">{item.product_name}</p>
										<p className="text-xs text-text-muted">
											{item.product_code} · {item.quantity} ×{' '}
											<Money amount={item.unit_price} size="xs" muted />
										</p>
									</div>
									<Money amount={item.line_total} size="sm" strong />
								</li>
							))}
						</ul>
						<Perforation />
						<div className="space-y-1.5">
							<ReceiptRow label="Subtotal">
								<Money amount={order.subtotal} size="sm" mono />
							</ReceiptRow>
							<ReceiptRow label="Kode unik">
								<Money amount={order.unique_code} size="sm" mono />
							</ReceiptRow>
							<ReceiptRow label="Total" emphasis>
								<Money amount={order.total_amount} size="md" mono strong />
							</ReceiptRow>
						</div>
					</Card>

					<Card padding="lg">
						<CardHeader
							title="Bukti pembayaran"
							description={
								order.proof_uploaded_at
									? `Diunggah ${formatWibDateTime(order.proof_uploaded_at)} WIB`
									: 'Belum diunggah'
							}
						/>
						{order.proof_url && order.has_proof ? (
							<div className="mt-3">
								<button
									type="button"
									onClick={() => setProofOpen(true)}
									className="group relative block overflow-hidden rounded-control border border-border"
									aria-label="Perbesar bukti pembayaran"
								>
									<img
										src={`${urls.adminOrderProof(order.id)}?v=${encodeURIComponent(order.proof_uploaded_at ?? '')}`}
										alt={`Bukti pembayaran pesanan ${order.id}`}
										width={480}
										height={320}
										loading="lazy"
										className="max-h-64 w-auto object-contain transition-opacity group-hover:opacity-90"
									/>
									<span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-ink/80 px-2 py-1 text-xs text-on-ink">
										<ZoomIn aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
										Perbesar
									</span>
								</button>
							</div>
						) : (
							<EmptyState
								title="Belum ada bukti"
								description="Siswa belum mengunggah foto bukti pembayaran."
								className="mt-3"
							/>
						)}
					</Card>

					<Card padding="lg">
						<CardHeader title="Riwayat review" description="Catatan audit approve/reject." />
						{order.reviews.length === 0 ? (
							<p className="mt-3 text-sm text-text-muted">
								Belum ada riwayat review untuk pesanan ini.
							</p>
						) : (
							<ol className="mt-3 space-y-3">
								{order.reviews.map((review) => (
									<li key={review.id} className="flex gap-3">
										<span
											className={
												review.action === 'APPROVE'
													? 'mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-success-soft text-success'
													: 'mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-danger-soft text-danger'
											}
										>
											{review.action === 'APPROVE' ? (
												<CircleCheck
													aria-hidden="true"
													className="h-4 w-4"
													strokeWidth={2}
												/>
											) : (
												<TriangleAlert
													aria-hidden="true"
													className="h-4 w-4"
													strokeWidth={1.75}
												/>
											)}
										</span>
										<div className="min-w-0 flex-1">
											<p className="text-sm font-medium text-text">
												{review.action === 'APPROVE' ? 'Disetujui' : 'Ditolak'} oleh{' '}
												{review.admin_username}
											</p>
											<p className="text-xs text-text-muted">
												{formatWibDateTime(review.created_at)} WIB
											</p>
											{review.verified_amount !== null ? (
												<p className="mt-0.5 text-xs text-text-muted">
													Nominal diterima:{' '}
													<Money amount={review.verified_amount} size="xs" mono />
												</p>
											) : null}
											{review.note ? (
												<p className="mt-1 rounded-control bg-surface-muted px-2 py-1 text-xs text-text">
													{review.note}
												</p>
											) : null}
										</div>
									</li>
								))}
							</ol>
						)}
					</Card>
				</div>

				<div className="space-y-4">
					<Card padding="lg" className="xl:sticky xl:top-20">
						<CardHeader title="Tindakan" description={meta.hint} />
						<div className="mt-3">
							{canReview ? (
								<>
									<Tabs
										items={[
											{ id: 'approve', label: 'Setujui' },
											{ id: 'reject', label: 'Tolak' }
										]}
										value={actionTab}
										onChange={(value) =>
											setActionTab(value === 'reject' ? 'reject' : 'approve')
										}
										ariaLabel="Pilih tindakan verifikasi"
									/>
									<div
										className="mt-3"
										role="tabpanel"
										id={`panel-${actionTab}`}
										aria-labelledby={`tab-${actionTab}`}
									>
										{actionTab === 'approve' ? (
											<ApproveForm order={order} />
										) : (
											<RejectForm order={order} />
										)}
									</div>
								</>
							) : null}

							{canPickup ? <PickupAction order={order} /> : null}

							{!canReview && !canPickup ? (
								<div className="rounded-control border border-border bg-surface-muted p-3 text-sm text-text-muted">
									<p className="font-medium text-text">
										{order.status === 'DIBAYAR' ? 'Pesanan sudah lunas.' : meta.label}
									</p>
									<p className="mt-1">
										{order.status === 'DIBAYAR'
											? 'Barang sudah diambil atau menunggu pengambilan.'
											: meta.hint}
									</p>
								</div>
							) : null}

							<div className="mt-4 space-y-2 border-t border-border pt-3 text-xs text-text-muted">
								<p className="flex items-center gap-1.5">
									<ShieldCheck
										aria-hidden="true"
										className="h-3.5 w-3.5"
										strokeWidth={1.75}
									/>
									Aksi memakai compare-and-set; aksi ganda ditolak server (409).
								</p>
								<a
									href={`/verifikasi/${order.verification_token}`}
									target="_blank"
									rel="noopener noreferrer"
									className="inline-flex items-center gap-1.5 font-medium text-primary-text hover:underline"
								>
									<ExternalLink
										aria-hidden="true"
										className="h-3.5 w-3.5"
										strokeWidth={1.75}
									/>
									Lihat halaman verifikasi publik
								</a>
							</div>
						</div>
					</Card>

					<Card padding="lg">
						<MonoMeta>Ringkasan cepat</MonoMeta>
						<ul className="mt-2 space-y-1.5 text-sm text-text">
							<li className="flex justify-between gap-2">
								<span className="text-text-muted">Total</span>
								<Money amount={order.total_amount} size="sm" mono strong />
							</li>
							<li className="flex justify-between gap-2">
								<span className="text-text-muted">Bukti</span>
								<span>{order.has_proof ? 'Ada' : 'Belum'}</span>
							</li>
							<li className="flex justify-between gap-2">
								<span className="text-text-muted">Unggah bukti</span>
								<span>
									{order.proof_uploaded_at
										? formatWibDateTime(order.proof_uploaded_at)
										: '-'}
								</span>
							</li>
						</ul>
					</Card>
				</div>
			</div>

			{/* Jangan muat endpoint proof bila pesanan belum punya bukti (menghindari 404). */}
			{proofOpen && order.proof_url && order.has_proof ? (
				<Modal open onClose={() => setProofOpen(false)} title="Bukti pembayaran" size="lg">
					<div className="flex flex-col items-center gap-2">
						<img
							src={`${urls.adminOrderProof(order.id)}?v=${encodeURIComponent(order.proof_uploaded_at ?? '')}`}
							alt={`Bukti pembayaran pesanan ${order.id}`}
							className="max-h-[70dvh] w-auto rounded-control object-contain"
						/>
						<a
							href={urls.adminOrderProof(order.id)}
							target="_blank"
							rel="noopener noreferrer"
							className={buttonClass({ variant: 'secondary', size: 'sm' })}
						>
							<ExternalLink aria-hidden="true" className="h-4 w-4" />
							Buka di tab baru
						</a>
					</div>
				</Modal>
			) : null}
		</div>
	);
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div>
			<dt className="text-xs text-text-muted">{label}</dt>
			<dd className="mt-0.5 text-text">{children}</dd>
		</div>
	);
}
