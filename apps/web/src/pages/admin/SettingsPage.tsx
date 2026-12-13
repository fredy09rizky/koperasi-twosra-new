import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, QrCode, RefreshCw, Save, ShieldCheck, Trash2 } from 'lucide-react';
import {
	LIMITS,
	QRIS_LIMITS,
	changePasswordSchema,
	formatWibDateTime,
	settingsUpdateSchema,
	toFieldErrors
} from '@koperasi/shared';
import type { AdminSettingsDto, QrisValidationDto } from '@koperasi/shared';
import { ApiError, api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { queryKeys } from '../../lib/query';
import { sanitizeQrSvg } from '../../lib/safe-svg';
import { useToast } from '../../lib/toast';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, MonoMeta } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Field } from '../../components/ui/Field';
import { FileDropzone } from '../../components/ui/FileDropzone';
import { IconButton } from '../../components/ui/IconButton';
import { Input } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { Skeleton } from '../../components/ui/Skeleton';
import { Switch } from '../../components/ui/Switch';
import { Textarea } from '../../components/ui/Textarea';
import { EmptyState } from '../../components/ui/EmptyState';

/** /admin/pengaturan — status toko, QRIS, kontak admin, ganti password. */
export function SettingsPage() {
	const {
		data: settings,
		isLoading,
		isError,
		refetch
	} = useQuery({
		queryKey: queryKeys.adminSettings,
		queryFn: api.settings,
		staleTime: 30_000
	});

	return (
		<div className="space-y-6">
			<PageHeader
				title="Pengaturan"
				description="Status toko, QRIS, dan keamanan akun."
				eyebrow="Sistem"
				actions={
					<Button
						variant="secondary"
						size="sm"
						onClick={() => void refetch()}
						icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
					>
						Segarkan
					</Button>
				}
			/>

			{isLoading ? (
				<div className="space-y-4">
					<Card padding="lg">
						<Skeleton className="h-5 w-40" />
						<Skeleton className="mt-3 h-24 w-full" />
					</Card>
					<Card padding="lg">
						<Skeleton className="h-5 w-40" />
						<Skeleton className="mt-3 h-40 w-full" />
					</Card>
				</div>
			) : null}

			{isError ? (
				<EmptyState
					title="Pengaturan gagal dimuat"
					description="Periksa koneksi lalu coba lagi."
					action={
						<Button variant="secondary" size="sm" onClick={() => void refetch()}>
							Coba lagi
						</Button>
					}
				/>
			) : null}

			{settings ? (
				<>
					{settings.updated_at ? (
						<MonoMeta>
							Terakhir diubah {formatWibDateTime(settings.updated_at)} WIB
							{settings.updated_by ? ` oleh ${settings.updated_by}` : ''}
						</MonoMeta>
					) : null}
					<SettingsForm key={settings.updated_at ?? 'baru'} settings={settings} />
					<ChangePasswordCard />
				</>
			) : null}
		</div>
	);
}

function SettingsForm({ settings }: { settings: AdminSettingsDto }) {
	const toast = useToast();
	const queryClient = useQueryClient();
	const [storeOpen, setStoreOpen] = useState(settings.store_open);
	const [storeNote, setStoreNote] = useState(settings.store_note ?? '');
	const [qrisPayload, setQrisPayload] = useState(settings.qris_payload ?? '');
	const [merchantName, setMerchantName] = useState(settings.qris_merchant_name ?? '');
	const [adminWa, setAdminWa] = useState(settings.admin_wa_number ?? '');
	const [openTime, setOpenTime] = useState(settings.open_time ?? '');
	const [closeTime, setCloseTime] = useState(settings.close_time ?? '');
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [serverError, setServerError] = useState<string | null>(null);
	const [qrisResult, setQrisResult] = useState<QrisValidationDto | null>(null);
	const [qrisError, setQrisError] = useState<string | null>(null);
	const [imageReset, setImageReset] = useState(0);
	const [confirmRemoveImage, setConfirmRemoveImage] = useState(false);

	const saveMutation = useMutation({
		mutationFn: (payload: Parameters<typeof api.updateSettings>[0]) => api.updateSettings(payload),
		onSuccess: () => {
			toast.success('Pengaturan disimpan');
			setServerError(null);
			void queryClient.invalidateQueries({ queryKey: queryKeys.adminSettings });
		},
		onError: (error) => {
			if (error instanceof ApiError) {
				setServerError(error.message);
				toast.error('Pengaturan gagal disimpan');
			} else {
				setServerError('Terjadi kesalahan. Coba lagi.');
			}
		}
	});

	const validateMutation = useMutation({
		mutationFn: () => api.validateQris(qrisPayload),
		onSuccess: (result) => {
			setQrisResult(result);
			setQrisError(result.valid ? null : result.errors.join(' · ') || 'String QRIS tidak valid');
		},
		onError: (error) => {
			setQrisResult(null);
			setQrisError(error instanceof ApiError ? error.message : 'Validasi QRIS gagal');
		}
	});

	const uploadImage = useMutation({
		mutationFn: (file: File) => api.uploadQrisImage(file),
		onSuccess: () => {
			toast.success('Foto QRIS tersimpan');
			setImageReset((value) => value + 1);
			void queryClient.invalidateQueries({ queryKey: queryKeys.adminSettings });
		},
		onError: (error) =>
			toast.error(error instanceof ApiError ? error.message : 'Foto QRIS gagal diunggah')
	});

	const removeImage = useMutation({
		mutationFn: () => api.deleteQrisImage(),
		onSuccess: () => {
			toast.success('Foto QRIS dihapus');
			setConfirmRemoveImage(false);
			void queryClient.invalidateQueries({ queryKey: queryKeys.adminSettings });
		},
		onError: (error) => {
			setConfirmRemoveImage(false);
			toast.error(error instanceof ApiError ? error.message : 'Gagal menghapus foto QRIS');
		}
	});

	/**
	 * Simpan per kartu. Menutup toko darurat tidak boleh ikut gagal hanya karena string
	 * QRIS yang sedang diketik belum valid, jadi setiap tombol mengirim bagiannya sendiri.
	 * `store_open` selalu disertakan karena skema server mewajibkannya.
	 */
	const handleSave = (scope: 'store' | 'qris') => {
		setServerError(null);
		const trimmedQris = qrisPayload.trim();
		const payload =
			scope === 'qris'
				? {
						store_open: storeOpen,
						qris_merchant_name: merchantName.trim() || null,
						// `qris_payload` opsional: string kosong tidak dikirim agar QRIS lama
						// tidak terhapus saat admin hanya mengubah nama merchant.
						...(trimmedQris ? { qris_payload: trimmedQris } : {})
					}
				: {
						store_open: storeOpen,
						store_note: storeNote.trim() || null,
						admin_wa_number: adminWa.trim() || null,
						open_time: openTime.trim() || null,
						close_time: closeTime.trim() || null
					};
		const result = settingsUpdateSchema.safeParse(payload);
		if (!result.success) {
			const fieldErrors = toFieldErrors(result.error);
			setErrors(fieldErrors);
			const firstKey = Object.keys(fieldErrors)[0];
			if (firstKey) document.getElementById(`setting-${firstKey}`)?.focus();
			return;
		}
		setErrors({});
		saveMutation.mutate(result.data);
	};

	const qrisPreview = qrisResult ? sanitizeQrSvg(qrisResult.preview_qr_svg) : null;
	const busy = saveMutation.isPending || uploadImage.isPending || removeImage.isPending;

	return (
		<div className="space-y-4">
			<Alert tone="info" title="Simpan per bagian">
				Setiap kartu punya tombol simpannya sendiri dan hanya menyimpan isian kartu itu.
			</Alert>

			{Object.keys(errors).length > 0 ? (
				<Alert tone="danger" title="Periksa kembali pengaturan">
					{Object.values(errors)[0]}
				</Alert>
			) : null}

			{serverError ? (
				<Alert tone="danger" title="Gagal menyimpan">
					{serverError}
				</Alert>
			) : null}

			<Card padding="lg">
				<CardHeader
					title="Status toko"
					description="Menutup toko menghentikan checkout baru; transaksi berjalan tetap diproses."
				/>
				<div className="mt-3 space-y-3">
					<Switch
						checked={storeOpen}
						onChange={setStoreOpen}
						label={storeOpen ? 'Koperasi menerima pesanan' : 'Koperasi sedang tutup'}
						description={
							storeOpen
								? 'Siswa dapat membuat pesanan baru.'
								: 'Siswa masih bisa melihat katalog, tapi tidak bisa checkout.'
						}
						disabled={busy}
					/>
					<Field
						htmlFor="setting-store_note"
						label="Catatan untuk siswa (opsional)"
						error={errors['store_note']}
						hint={`Maksimal ${LIMITS.MAX_STORE_NOTE} karakter.`}
					>
						<Input
							id="setting-store_note"
							value={storeNote}
							maxLength={LIMITS.MAX_STORE_NOTE}
							onChange={(event) => setStoreNote(event.target.value)}
							placeholder="Contoh: buka lagi Senin pagi"
						/>
					</Field>
					<Field
						htmlFor="setting-admin_wa_number"
						label="Nomor WhatsApp admin"
						error={errors['admin_wa_number']}
						hint="Ditampilkan publik agar siswa bisa bertanya (contoh: 081234567890)."
					>
						<Input
							id="setting-admin_wa_number"
							inputMode="tel"
							value={adminWa}
							onChange={(event) => setAdminWa(event.target.value)}
							placeholder="081234567890"
						/>
					</Field>
					<div className="grid gap-3 sm:grid-cols-2">
						<Field
							htmlFor="setting-open_time"
							label="Jam buka (WIB)"
							error={errors['open_time']}
							hint="Hanya untuk teks tampilan di halaman siswa."
						>
							<Input
								id="setting-open_time"
								type="time"
								value={openTime}
								onChange={(event) => setOpenTime(event.target.value)}
							/>
						</Field>
						<Field
							htmlFor="setting-close_time"
							label="Jam tutup (WIB)"
							error={errors['close_time']}
							hint="Tidak membatasi checkout; tutup pesanan lewat saklar di atas."
						>
							<Input
								id="setting-close_time"
								type="time"
								value={closeTime}
								onChange={(event) => setCloseTime(event.target.value)}
							/>
						</Field>
					</div>
				</div>
				<div className="mt-4 flex justify-end border-t border-border pt-3">
					<Button
						onClick={() => handleSave('store')}
						loading={saveMutation.isPending}
						loadingLabel="Menyimpan"
						disabled={busy && !saveMutation.isPending}
						icon={<Save aria-hidden="true" className="h-4 w-4" />}
					>
						Simpan status toko
					</Button>
				</div>
			</Card>

			<Card padding="lg">
				<CardHeader
					title="QRIS merchant"
					description="String QRIS statis diubah server menjadi QR dinamis bernominal."
					action={
						<Badge tone={settings.qris_payload ? 'success' : 'warning'}>
							{settings.qris_payload ? 'Terisi' : 'Belum diatur'}
						</Badge>
					}
				/>
				<div className="mt-3 space-y-3">
					<Field
						htmlFor="setting-qris_payload"
						label="String QRIS statis"
						error={errors['qris_payload']}
						hint={`Tempel payload dari aplikasi merchant. ${qrisPayload.length}/${QRIS_LIMITS.MAX_PAYLOAD_LENGTH} karakter.`}
					>
						<Textarea
							id="setting-qris_payload"
							rows={4}
							value={qrisPayload}
							onChange={(event) => setQrisPayload(event.target.value)}
							placeholder="00020101021126…"
							className="font-mono text-sm"
						/>
					</Field>
					<div className="flex flex-wrap items-center gap-2">
						<Button
							variant="secondary"
							size="sm"
							onClick={() => validateMutation.mutate()}
							loading={validateMutation.isPending}
							loadingLabel="Memeriksa"
							disabled={qrisPayload.trim().length < QRIS_LIMITS.MIN_PAYLOAD_LENGTH}
							icon={<QrCode aria-hidden="true" className="h-4 w-4" />}
						>
							Validasi
						</Button>
						<Button
							variant="ghost"
							size="sm"
							onClick={() => validateMutation.mutate()}
							disabled={qrisPayload.trim().length < QRIS_LIMITS.MIN_PAYLOAD_LENGTH}
						>
							Cek ulang
						</Button>
					</div>

					<Field
						htmlFor="setting-qris_merchant_name"
						label="Nama merchant tampilan (opsional)"
						error={errors['qris_merchant_name']}
						hint="Dipakai di kartu pembayaran siswa. Kosongkan untuk memakai nama dari payload."
					>
						<Input
							id="setting-qris_merchant_name"
							value={merchantName}
							maxLength={60}
							onChange={(event) => setMerchantName(event.target.value)}
							placeholder="KOPERASI TWOSRA"
						/>
					</Field>

					{qrisError ? (
						<Alert tone="danger" title="QRIS tidak valid">
							{qrisError}
						</Alert>
					) : null}

					{qrisResult?.valid ? (
						<div className="rounded-control border border-border bg-surface-muted p-3">
							<div className="flex flex-wrap items-center gap-2">
								<Badge tone="success" dot>
									Valid
								</Badge>
								<Badge tone="neutral">
									{qrisResult.method === 'static' ? 'Statis' : 'Dinamis'}
								</Badge>
								<span className="text-sm text-text">{qrisResult.merchant_name ?? '-'}</span>
								{qrisResult.merchant_city ? (
									<span className="text-sm text-text-muted">
										· {qrisResult.merchant_city}
									</span>
								) : null}
							</div>
							{qrisResult.already_dynamic ? (
								<Alert tone="warning" className="mt-2" title="String ini sudah dinamis">
									Gunakan QRIS statis (tanpa nominal) dari merchant agar server bisa mengisi
									nominal otomatis.
								</Alert>
							) : null}
							{qrisPreview ? (
								<div className="mt-3 flex items-start gap-3">
									<div
										className="w-32 shrink-0 rounded-control border border-border bg-white p-1.5 [&_svg]:h-auto [&_svg]:w-full"
										dangerouslySetInnerHTML={{ __html: qrisPreview }}
									/>
									<div className="min-w-0 text-xs text-text-muted">
										<p className="font-medium text-text">Pratinjau QR dinamis</p>
										<p className="mt-1">
											Nominal percobaan dari server, bukan tagihan nyata.
										</p>
										<p className="mt-1 break-all font-mono text-[11px]">
											{qrisResult.dynamic_preview?.slice(0, 80)}…
										</p>
									</div>
								</div>
							) : null}
						</div>
					) : null}

					<div className="border-t border-border pt-3">
						<p className="mb-2 text-sm font-medium text-text">Foto QRIS (opsional)</p>
						<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px] sm:items-start">
							<FileDropzone
								label="Unggah foto QRIS merchant"
								hint={`JPG/PNG/WebP, maksimal ${Math.round(LIMITS.QRIS_IMAGE_MAX_BYTES / (1024 * 1024))} MB`}
								maxBytes={LIMITS.QRIS_IMAGE_MAX_BYTES}
								onFile={(file) => uploadImage.mutate(file)}
								disabled={busy}
								resetToken={imageReset}
							/>
							<div className="flex h-32 w-full max-w-[140px] items-center justify-center overflow-hidden rounded-control border border-border bg-surface-muted">
								{settings.qris_image_url ? (
									<img
										src={settings.qris_image_url}
										alt="Foto QRIS merchant"
										className="h-full w-full object-contain"
									/>
								) : (
									<span className="px-2 text-center text-xs text-text-muted">
										Belum ada foto
									</span>
								)}
							</div>
						</div>
						{settings.qris_image_url ? (
							<Button
								variant="dangerOutline"
								size="sm"
								className="mt-2"
								onClick={() => setConfirmRemoveImage(true)}
								icon={<Trash2 aria-hidden="true" className="h-4 w-4" />}
							>
								Hapus foto QRIS
							</Button>
						) : null}
					</div>
				</div>
				<div className="mt-4 flex justify-end border-t border-border pt-3">
					<Button
						onClick={() => handleSave('qris')}
						loading={saveMutation.isPending}
						loadingLabel="Menyimpan"
						disabled={busy && !saveMutation.isPending}
						icon={<Save aria-hidden="true" className="h-4 w-4" />}
					>
						Simpan QRIS
					</Button>
				</div>
			</Card>

			{confirmRemoveImage ? (
				<ConfirmDialog
					open
					title="Hapus foto QRIS?"
					message="Foto hanya dipakai untuk tampilan. QR dinamis tetap dibuat dari string QRIS statis."
					confirmLabel="Ya, hapus"
					loading={removeImage.isPending}
					onCancel={() => setConfirmRemoveImage(false)}
					onConfirm={() => removeImage.mutate()}
				/>
			) : null}
		</div>
	);
}

function PasswordField({
	id,
	label,
	value,
	onChange,
	error,
	autoComplete
}: {
	id: string;
	label: string;
	value: string;
	onChange: (value: string) => void;
	error?: string;
	autoComplete: string;
}) {
	const [show, setShow] = useState(false);
	return (
		<Field htmlFor={id} label={label} required error={error}>
			<div className="relative">
				<Input
					id={id}
					type={show ? 'text' : 'password'}
					autoComplete={autoComplete}
					value={value}
					onChange={(event) => onChange(event.target.value)}
					className="pr-11"
				/>
				<div className="absolute right-0.5 top-1/2 -translate-y-1/2">
					<IconButton
						label={show ? `Sembunyikan ${label}` : `Tampilkan ${label}`}
						variant="ghost"
						size="sm"
						aria-pressed={show}
						onClick={() => setShow((current) => !current)}
					>
						{show ? (
							<EyeOff aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
						) : (
							<Eye aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
						)}
					</IconButton>
				</div>
			</div>
		</Field>
	);
}

function ChangePasswordCard() {
	const toast = useToast();
	const navigate = useNavigate();
	const { logout } = useAuth();
	const [current, setCurrent] = useState('');
	const [next, setNext] = useState('');
	const [confirm, setConfirm] = useState('');
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [serverError, setServerError] = useState<string | null>(null);

	const mutation = useMutation({
		mutationFn: (payload: { current_password: string; new_password: string; confirm_password: string }) =>
			api.changePassword(payload),
		onSuccess: async () => {
			toast.success('Password diubah, silakan masuk ulang');
			await logout();
			navigate('/admin/login', { replace: true });
		},
		onError: (error) => {
			if (error instanceof ApiError) {
				setServerError(error.message);
				if (Object.keys(error.fieldErrors).length > 0) setErrors(error.fieldErrors);
			} else {
				setServerError('Terjadi kesalahan. Coba lagi.');
			}
		}
	});

	const submit = () => {
		setServerError(null);
		const result = changePasswordSchema.safeParse({
			current_password: current,
			new_password: next,
			confirm_password: confirm
		});
		if (!result.success) {
			const fieldErrors = toFieldErrors(result.error);
			setErrors(fieldErrors);
			const firstKey = Object.keys(fieldErrors)[0];
			const idMap: Record<string, string> = {
				current_password: 'password-current',
				new_password: 'password-new',
				confirm_password: 'password-confirm'
			};
			if (firstKey) document.getElementById(idMap[firstKey] ?? '')?.focus();
			return;
		}
		setErrors({});
		mutation.mutate(result.data);
	};

	return (
		<Card padding="lg">
			<CardHeader
				title="Ganti password"
				description="Mengganti password mengakhiri semua sesi admin."
				action={
					<span className="inline-flex items-center gap-1 text-xs text-text-muted">
						<KeyRound aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
						Min. {LIMITS.PASSWORD_MIN_LENGTH} karakter
					</span>
				}
			/>
			<div className="mt-3 grid gap-3 sm:grid-cols-2">
				<PasswordField
					id="password-current"
					label="Password lama"
					value={current}
					onChange={setCurrent}
					error={errors['current_password']}
					autoComplete="current-password"
				/>
				<div className="hidden sm:block" />
				<PasswordField
					id="password-new"
					label="Password baru"
					value={next}
					onChange={setNext}
					error={errors['new_password']}
					autoComplete="new-password"
				/>
				<PasswordField
					id="password-confirm"
					label="Ulangi password baru"
					value={confirm}
					onChange={setConfirm}
					error={errors['confirm_password']}
					autoComplete="new-password"
				/>
			</div>
			<div className="mt-3 flex items-start gap-2 rounded-control bg-surface-muted p-2.5 text-xs text-text-muted">
				<ShieldCheck
					aria-hidden="true"
					className="mt-0.5 h-4 w-4 shrink-0 text-primary-text"
					strokeWidth={1.75}
				/>
				<p>Gunakan huruf dan angka, jangan sama dengan password lama, dan jangan dibagikan.</p>
			</div>
			{serverError ? (
				<Alert tone="danger" className="mt-3" title="Gagal mengganti password">
					{serverError}
				</Alert>
			) : null}
			<div className="mt-3">
				<Button
					onClick={submit}
					loading={mutation.isPending}
					loadingLabel="Menyimpan"
					icon={<KeyRound aria-hidden="true" className="h-4 w-4" />}
				>
					Simpan password baru
				</Button>
			</div>
		</Card>
	);
}
