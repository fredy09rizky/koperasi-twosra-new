import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
	Ban,
	ChevronDown,
	ChevronUp,
	CircleCheck,
	Clock,
	Download,
	ExternalLink,
	MessageCircle,
	QrCode,
	Receipt,
	RefreshCw,
	TriangleAlert
} from 'lucide-react';
import {
	formatRupiah,
	formatWibDate,
	formatWibDateTime,
	isValidWaNumber,
	normalizeWaNumber
} from '@koperasi/shared';
import type { PaymentInstructionDto, StudentOrderDto } from '@koperasi/shared';
import { ApiError, api, urls } from '../../lib/api';
import { downloadOrderReceipt } from '../../lib/pdf';
import { queryKeys } from '../../lib/query';
import { sanitizeQrSvg } from '../../lib/safe-svg';
import { playSound } from '../../lib/sound';
import { useToast } from '../../lib/toast';
import { useCountdown } from '../../lib/use-countdown';
import { cn } from '../../lib/cn';
import { Alert } from '../ui/Alert';
import { Button, buttonClass } from '../ui/Button';
import { Card, MonoMeta, Perforation, ReceiptRow } from '../ui/Card';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CopyButton } from '../ui/CopyButton';
import { Money } from '../ui/Money';
import { StatusBadge } from '../ui/StatusBadge';
import { ProofUploader } from './ProofUploader';

function waLink(waNumber: string | null | undefined, message: string): string | null {
	if (!waNumber) return null;
	const normalized = normalizeWaNumber(waNumber);
	if (!isValidWaNumber(normalized)) return null;
	return `https://wa.me/${normalized.replace(/^0/, '62')}?text=${encodeURIComponent(message)}`;
}

export function OrderIdentity({ order }: { order: StudentOrderDto }) {
	return (
		<Card padding="lg">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<MonoMeta>ID pesanan</MonoMeta>
					<p className="mt-0.5 break-all font-mono text-base font-bold text-text">{order.id}</p>
				</div>
				<StatusBadge status={order.status} />
			</div>
			<Perforation />
			<dl className="grid grid-cols-2 gap-3 text-sm">
				<div className="col-span-2 sm:col-span-1">
					<dt className="text-xs text-text-muted">Pemesan</dt>
					<dd className="font-medium text-text">
						{order.customer_name} · {order.customer_class}
					</dd>
				</div>
				<div>
					<dt className="text-xs text-text-muted">Dibuat</dt>
					<dd className="text-text">{formatWibDateTime(order.created_at)} WIB</dd>
				</div>
				<div>
					<dt className="text-xs text-text-muted">Ambil</dt>
					<dd className="text-text">
						{formatWibDate(order.pickup_date)} · {order.pickup_slot_label}
					</dd>
				</div>
			</dl>
			<Perforation />
			<MonoMeta className="mb-2">Rincian tagihan</MonoMeta>
			<ul className="space-y-1.5">
				{order.items.map((item) => (
					<li
						key={`${item.product_code}-${item.product_name}`}
						className="flex justify-between gap-3 text-sm"
					>
						<span className="min-w-0 text-text">
							{item.product_name} <span className="text-text-muted">×{item.quantity}</span>
						</span>
						<Money amount={item.line_total} size="sm" />
					</li>
				))}
			</ul>
			<div className="mt-3 space-y-1.5 border-t border-border pt-3">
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
	);
}

/** Panel MENUNGGU_PEMBAYARAN: QR dinamis dari server, hitung mundur, unggah bukti, batal. */
export function PaymentPanel({
	order,
	payment,
	adminWa,
	onChange
}: {
	order: StudentOrderDto;
	payment: PaymentInstructionDto | null;
	adminWa: string | null;
	onChange: () => void;
}) {
	const toast = useToast();
	const queryClient = useQueryClient();
	const [confirmCancel, setConfirmCancel] = useState(false);
	const [showSteps, setShowSteps] = useState(false);
	const expiresAt = payment?.expires_at ?? order.expires_at;
	const countdown = useCountdown(expiresAt);
	const qrSvg = sanitizeQrSvg(payment?.qr_svg);
	const amount = payment?.amount ?? order.total_amount;
	const uniqueCode = payment?.unique_code ?? order.unique_code;
	const merchant = payment?.merchant_name ?? 'KOPERASI TWOSRA';
	const wa = waLink(adminWa, `Halo admin, saya ingin bertanya soal pesanan ${order.id}.`);

	const cancelMutation = useMutation({
		mutationFn: () => api.cancelOrder(order.lookup_token),
		onSuccess: () => {
			setConfirmCancel(false);
			toast.success('Pesanan dibatalkan');
			void queryClient.invalidateQueries({ queryKey: queryKeys.order(order.lookup_token) });
			onChange();
		},
		onError: (error) => {
			setConfirmCancel(false);
			toast.error(error instanceof ApiError ? error.message : 'Pesanan gagal dibatalkan');
		}
	});

	// Normalnya `order.payment` selalu terisi saat MENUNGGU_PEMBAYARAN
	// (server mengirimkannya di GET maupun POST). Ini hanya jaring pengaman.
	if (!payment) {
		return (
			<Card padding="lg">
				<div className="flex items-start gap-3">
					<span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-warning-soft text-warning">
						<QrCode aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
					</span>
					<div className="min-w-0">
						<h2 className="font-display text-lg font-semibold text-text">
							Instruksi QRIS belum termuat
						</h2>
						<p className="mt-1 text-sm text-text-muted">
							Data pembayaran belum tersedia dari server. Muat ulang sebentar lagi; bila tetap
							kosong, hubungi admin dengan menyebutkan ID pesanan.
						</p>
					</div>
				</div>
				<div className="mt-3 flex flex-wrap gap-2">
					<Button
						variant="secondary"
						onClick={onChange}
						icon={<RefreshCw aria-hidden="true" className="h-4 w-4" />}
					>
						Muat ulang
					</Button>
					{wa ? (
						<a
							href={wa}
							target="_blank"
							rel="noopener noreferrer"
							className={buttonClass({ variant: 'ghost' })}
						>
							<MessageCircle aria-hidden="true" className="h-4 w-4" />
							Tanya admin
						</a>
					) : null}
				</div>
			</Card>
		);
	}

	const downloadQr = () => {
		if (!qrSvg) return;
		const blob = new Blob([qrSvg], { type: 'image/svg+xml;charset=utf-8' });
		const objectUrl = URL.createObjectURL(blob);
		const anchor = document.createElement('a');
		anchor.href = objectUrl;
		anchor.download = `QRIS-${order.id}.svg`;
		// Anchor harus ada di DOM dan URL belum boleh di-revoke saat click(); Firefox/Safari
		// membatalkan unduhan bila objek URL sudah dilepas sebelum unduhan dimulai.
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
		toast.success('QR diunduh');
	};

	return (
		<div className="space-y-4">
			{countdown.isExpired ? (
				<Alert tone="warning" title="Waktu pembayaran habis">
					Muat ulang status untuk memeriksa apakah pesanan masih berlaku.
					<Button variant="secondary" size="sm" className="ml-2" onClick={onChange}>
						Periksa status
					</Button>
				</Alert>
			) : null}

			<Card padding="lg">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div>
						<MonoMeta>Nominal yang harus dibayar</MonoMeta>
						<p className="mt-0.5 font-mono text-3xl font-bold tracking-tight text-text">
							{formatRupiah(amount)}
						</p>
						<p className="text-xs text-text-muted">
							Termasuk kode unik <span className="font-mono">{uniqueCode}</span> · jangan
							dibulatkan
						</p>
					</div>
					<div className="text-right">
						<MonoMeta>Bayar sebelum</MonoMeta>
						<p
							className={cn(
								'mt-0.5 font-mono text-xl font-bold tabular',
								countdown.isExpired ? 'text-danger' : 'text-text'
							)}
							aria-live="polite"
						>
							{countdown.isExpired ? 'Habis' : countdown.label}
						</p>
						<p className="text-xs text-text-muted">{formatWibDateTime(expiresAt)} WIB</p>
					</div>
				</div>

				<Perforation />

				<div className="flex flex-col items-center gap-3">
					{qrSvg ? (
						<div
							className="w-[200px] max-w-full rounded-control border border-border bg-white p-2 [&_svg]:h-auto [&_svg]:w-full"
							// Satu-satunya dangerouslySetInnerHTML: SVG QR dari server, sudah dicek prefix <svg.
							dangerouslySetInnerHTML={{ __html: qrSvg }}
						/>
					) : (
						<div className="grid w-[200px] max-w-full place-items-center rounded-control border border-dashed border-border-strong bg-surface-muted p-6 text-center">
							<QrCode
								aria-hidden="true"
								className="h-7 w-7 text-text-muted"
								strokeWidth={1.5}
							/>
							<p className="mt-2 text-xs text-text-muted">
								QR gagal ditampilkan. Muat ulang halaman ini.
							</p>
							<Button variant="ghost" size="sm" className="mt-2" onClick={onChange}>
								Muat ulang
							</Button>
						</div>
					)}
					<p className="text-center text-xs text-text-muted">
						Merchant: <span className="font-medium text-text">{merchant}</span>
					</p>
					<div className="flex flex-wrap justify-center gap-2">
						<CopyButton value={String(amount)} label="Salin nominal" />
						{qrSvg ? (
							<Button
								variant="secondary"
								onClick={downloadQr}
								icon={<Download aria-hidden="true" className="h-4 w-4" />}
							>
								Unduh QR
							</Button>
						) : null}
					</div>
				</div>

				<Perforation />

				<div className="flex items-center justify-between gap-2">
					<h3 className="text-base font-semibold text-text">Cara bayar</h3>
					<Button
						variant="ghost"
						size="sm"
						onClick={() => setShowSteps((value) => !value)}
						icon={
							showSteps ? (
								<ChevronUp className="h-4 w-4" />
							) : (
								<ChevronDown className="h-4 w-4" />
							)
						}
					>
						{showSteps ? 'Sembunyikan' : 'Lihat langkah'}
					</Button>
				</div>
				<ol className="mt-2 grid gap-2 text-sm text-text-muted">
					<li className="flex gap-2">
						<span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary-text">
							1
						</span>
						<span className="min-w-0">
							Buka aplikasi bank atau e-wallet, pilih{' '}
							<span className="font-medium text-text">Scan QRIS</span>.
						</span>
					</li>
					<li className="flex gap-2">
						<span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary-text">
							2
						</span>
						<span className="min-w-0">
							Pindai QR di atas dan pastikan nominalnya pas, termasuk kode unik.
						</span>
					</li>
					<li className="flex gap-2">
						<span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary-text">
							3
						</span>
						<span className="min-w-0">
							Simpan bukti bayar, lalu unggah di bagian bawah halaman ini.
						</span>
					</li>
					<li className="flex gap-2">
						<span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary-text">
							4
						</span>
						<span className="min-w-0">
							Tunggu admin memverifikasi. Status berubah otomatis saat halaman terbuka.
						</span>
					</li>
				</ol>
				{showSteps ? (
					<Alert tone="info" className="mt-3">
						Bayar sekali saja. Jangan menutup halaman ini sebelum bukti terunggah. Jika nominal di
						aplikasi bank berbeda, jangan lanjutkan — hubungi admin dulu.
					</Alert>
				) : null}
			</Card>

			<Card padding="lg">
				{order.can_upload_proof ? (
					<ProofUploader
						token={order.lookup_token}
						title="Unggah bukti pembayaran"
						hint="Foto/screenshot bukti transfer, JPG/PNG/WebP maksimal 3 MB"
						onUploaded={onChange}
					/>
				) : (
					<Alert tone="warning" title="Bukti tidak dapat diunggah">
						Batas waktu pembayaran sudah lewat atau batas unggahan sudah tercapai. Muat ulang
						status pesanan; bila stokmu masih ditahan, hubungi admin koperasi.
					</Alert>
				)}
			</Card>

			<div className="flex flex-wrap items-center justify-between gap-2">
				{wa ? (
					<a
						href={wa}
						target="_blank"
						rel="noopener noreferrer"
						className={buttonClass({ variant: 'secondary' })}
					>
						<MessageCircle aria-hidden="true" className="h-4 w-4" />
						Tanya admin
					</a>
				) : (
					<span className="text-xs text-text-muted">Nomor admin belum diatur.</span>
				)}
				{order.can_cancel ? (
					<Button
						variant="dangerOutline"
						onClick={() => setConfirmCancel(true)}
						icon={<Ban aria-hidden="true" className="h-4 w-4" />}
					>
						Batalkan pesanan
					</Button>
				) : null}
			</div>

			{order.can_cancel ? (
				<ConfirmDialog
					open={confirmCancel}
					title="Batalkan pesanan?"
					message={`Pesanan ${order.id} akan dibatalkan dan stok dilepas. Tindakan ini tidak bisa diurungkan.`}
					confirmLabel="Ya, batalkan"
					loading={cancelMutation.isPending}
					onCancel={() => setConfirmCancel(false)}
					onConfirm={() => cancelMutation.mutate()}
				/>
			) : null}
		</div>
	);
}

/**
 * Panel MENUNGGU_VERIFIKASI: menunggu admin dan pratinjau bukti.
 * Ganti bukti belum diizinkan pada status ini (server menolak dengan
 * `409 INVALID_ORDER_STATUS`); siswa menunggu keputusan admin dulu.
 */
export function WaitingPanel({ order }: { order: StudentOrderDto }) {
	const proofUrl = `${urls.orderProof(order.lookup_token)}?v=${encodeURIComponent(order.proof_uploaded_at ?? '')}`;

	return (
		<div className="space-y-4">
			<Card padding="lg">
				<div className="flex items-start gap-3">
					<span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-info-soft text-info">
						<Clock aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
					</span>
					<div className="min-w-0">
						<h2 className="font-display text-lg font-semibold text-text">
							Bukti sedang dicek admin
						</h2>
						<p className="mt-1 text-sm text-text-muted" aria-live="polite">
							Pembayaranmu sudah tercatat
							{order.proof_uploaded_at
								? ` pada ${formatWibDateTime(order.proof_uploaded_at)} WIB`
								: ''}
							. Halaman ini memeriksa status setiap 20 detik selama terbuka.
						</p>
					</div>
				</div>
				{order.proof_uploaded_at ? (
					<>
						<Perforation />
						<MonoMeta className="mb-2">Bukti terunggah</MonoMeta>
						<a href={proofUrl} target="_blank" rel="noopener noreferrer" className="inline-block">
							<img
								src={proofUrl}
								alt="Bukti pembayaran yang kamu unggah"
								width={320}
								height={320}
								loading="lazy"
								className="max-h-64 w-auto rounded-control border border-border object-contain"
							/>
						</a>
						<p className="mt-1 text-xs text-text-muted">
							Klik gambar untuk membuka ukuran penuh.
						</p>
					</>
				) : null}
			</Card>
		</div>
	);
}

/** Panel DIBAYAR: sukses, jadwal ambil, struk PDF, verifikasi publik. */
export function PaidPanel({ order }: { order: StudentOrderDto }) {
	const toast = useToast();
	const [downloading, setDownloading] = useState(false);
	const soundPlayed = useRef(false);
	const verificationUrl = `${window.location.origin}/verifikasi/${order.verification_token}`;

	useEffect(() => {
		if (soundPlayed.current) return;
		soundPlayed.current = true;
		playSound('success');
	}, []);

	const handleDownload = async () => {
		try {
			setDownloading(true);
			await downloadOrderReceipt(order, verificationUrl);
			toast.success('Struk berhasil diunduh');
		} catch {
			toast.error('Gagal membuat struk. Coba lagi.');
		} finally {
			setDownloading(false);
		}
	};

	return (
		<div className="space-y-4">
			<Card padding="lg" className="border-success/30 bg-success-soft/60">
				<div className="flex items-start gap-3">
					<span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-success text-white">
						<CircleCheck aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
					</span>
					<div>
						<h2 className="font-display text-lg font-semibold text-text">Pembayaran diterima</h2>
						<p className="mt-1 text-sm text-text-muted">
							{order.paid_at ? `Diverifikasi ${formatWibDateTime(order.paid_at)} WIB. ` : ''}
							Tunjukkan struk ini saat mengambil pesanan.
						</p>
					</div>
				</div>
				<Perforation />
				<dl className="grid gap-3 text-sm sm:grid-cols-2">
					<div>
						<dt className="text-xs text-text-muted">Jadwal ambil</dt>
						<dd className="font-medium text-text">
							{formatWibDate(order.pickup_date)} · {order.pickup_slot_label} (
							{order.pickup_slot_time})
						</dd>
					</div>
					<div>
						<dt className="text-xs text-text-muted">Status pengambilan</dt>
						<dd className="mt-0.5">
							<span
								className={cn(
									'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
									order.pickup_status === 'SUDAH_DIAMBIL'
										? 'bg-success-soft text-success'
										: 'bg-warning-soft text-warning'
								)}
							>
								{order.pickup_status === 'SUDAH_DIAMBIL'
									? `Sudah diambil${order.picked_up_at ? ` · ${formatWibDateTime(order.picked_up_at)} WIB` : ''}`
									: 'Belum diambil'}
							</span>
						</dd>
					</div>
				</dl>
				<div className="mt-4 flex flex-wrap gap-2">
					<Button
						onClick={handleDownload}
						loading={downloading}
						loadingLabel="Menyiapkan struk"
						icon={<Receipt aria-hidden="true" className="h-4 w-4" />}
					>
						Unduh struk PDF
					</Button>
					<Link to="/" className={buttonClass({ variant: 'secondary' })}>
						Kembali ke katalog
					</Link>
				</div>
			</Card>

			<Card padding="lg">
				<MonoMeta className="mb-2">Verifikasi publik</MonoMeta>
				<p className="text-sm text-text-muted">
					Petugas bisa memeriksa keaslian pesanan lewat tautan berikut. Tautan ini tidak menampilkan
					nomor WhatsApp.
				</p>
				<div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
					<a
						href={verificationUrl}
						className="min-w-0 break-all rounded-control bg-surface-muted px-3 py-2 font-mono text-xs text-text"
					>
						{verificationUrl}
					</a>
					<CopyButton value={verificationUrl} label="Salin tautan" />
					<a
						href={verificationUrl}
						target="_blank"
						rel="noopener noreferrer"
						className={buttonClass({ variant: 'ghost', size: 'md' })}
					>
						<ExternalLink aria-hidden="true" className="h-4 w-4" />
						Buka
					</a>
				</div>
				<p className="mt-2 flex items-center gap-1.5 text-xs text-text-muted">
					<TriangleAlert aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
					Simpan struk PDF sebagai bukti utama pengambilan.
				</p>
			</Card>
		</div>
	);
}

/** Panel DITOLAK: alasan admin + unggah ulang. */
export function RejectedPanel({ order, onChange }: { order: StudentOrderDto; onChange: () => void }) {
	return (
		<div className="space-y-4">
			<Card padding="lg" className="border-danger/30">
				<div className="flex items-start gap-3">
					<span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-danger-soft text-danger">
						<TriangleAlert aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
					</span>
					<div className="min-w-0">
						<h2 className="font-display text-lg font-semibold text-text">Bukti belum sesuai</h2>
						{order.rejection_reason ? (
							<p className="mt-1 text-sm text-text">Alasan admin: “{order.rejection_reason}”</p>
						) : (
							<p className="mt-1 text-sm text-text-muted">Admin menolak bukti sebelumnya.</p>
						)}
						<p className="mt-1 text-sm text-text-muted">
							Unggah ulang bukti yang benar sebelum batas waktu. Stokmu masih ditahan sampai
							bukti baru diverifikasi.
						</p>
					</div>
				</div>
				<Perforation />
				{order.can_upload_proof ? (
					<ProofUploader
						token={order.lookup_token}
						title="Unggah ulang bukti"
						hint="Pastikan nominal, tanggal, dan nama merchant terlihat jelas."
						onUploaded={onChange}
					/>
				) : (
					<Alert tone="warning" title="Tidak bisa unggah ulang">
						Batas waktu atau jumlah unggahan habis. Hubungi admin koperasi.
					</Alert>
				)}
			</Card>
		</div>
	);
}

/** Panel KEDALUWARSA / DIBATALKAN. */
export function ClosedPanel({ order }: { order: StudentOrderDto }) {
	const expired = order.status === 'KEDALUWARSA';
	return (
		<Card padding="lg">
			<MonoMeta>{expired ? 'Kedaluwarsa' : 'Dibatalkan'}</MonoMeta>
			<h2 className="mt-1 font-display text-lg font-semibold text-text">
				{expired ? 'Waktu pembayaran habis' : 'Pesanan dibatalkan'}
			</h2>
			<p className="mt-1 text-sm text-text-muted">
				{expired
					? 'Stok sudah dilepas kembali ke koperasi. Silakan buat pesanan baru bila masih perlu.'
					: 'Pesanan ini sudah dibatalkan dan tidak perlu dibayar.'}
			</p>
			<div className="mt-4 flex flex-wrap gap-2">
				<Link to="/" className={buttonClass({ variant: 'primary' })}>
					Kembali ke katalog
				</Link>
				<Link to="/lacak" className={buttonClass({ variant: 'secondary' })}>
					Lacak pesanan lain
				</Link>
			</div>
		</Card>
	);
}
