import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageOff, Upload } from 'lucide-react';
import { LIMITS, productInputSchema, suggestedCategories, toFieldErrors } from '@koperasi/shared';
import type { ProductDto, ProductInput } from '@koperasi/shared';
import { ApiError, api } from '../../lib/api';
import { queryKeys } from '../../lib/query';
import { useToast } from '../../lib/toast';
import { cn } from '../../lib/cn';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { FileDropzone } from '../ui/FileDropzone';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';

type ImageMethod = 'url' | 'upload';

type FormState = {
	code: string;
	name: string;
	price: string;
	stock: string;
	category: string;
	imageUrl: string;
};

const EMPTY_FORM: FormState = {
	code: '',
	name: '',
	price: '',
	stock: '',
	category: 'Alat Tulis',
	imageUrl: ''
};

function isAllowedImageUrl(url: string, allowedDomains: string[]): boolean {
	if (!url) return true;
	if (url.startsWith('/')) return true;
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return false;
	}
	if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
	const hostname = parsed.hostname;
	return allowedDomains.some((domain) => {
		const normalized = domain.trim().toLowerCase();
		if (!normalized) return false;
		if (normalized.startsWith('*.')) return hostname.endsWith(normalized.slice(1));
		return hostname === normalized;
	});
}

/** Modal tambah/edit produk dengan validasi satu sumber (`productInputSchema`). */
export function ProductFormModal({
	open,
	product,
	onClose
}: {
	open: boolean;
	product: ProductDto | null;
	onClose: () => void;
}) {
	const toast = useToast();
	const queryClient = useQueryClient();
	const [form, setForm] = useState<FormState>(EMPTY_FORM);
	const [imageMethod, setImageMethod] = useState<ImageMethod>('url');
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [serverError, setServerError] = useState<{ message: string; code: string } | null>(null);

	const { data: policy } = useQuery({
		queryKey: queryKeys.adminImagePolicy,
		queryFn: api.imagePolicy,
		staleTime: 10 * 60_000,
		enabled: open
	});

	useEffect(() => {
		if (!open) return;
		setErrors({});
		setServerError(null);
		if (product) {
			setForm({
				code: product.code,
				name: product.name,
				price: String(product.price),
				stock: String(product.stock),
				category: product.category,
				imageUrl: product.image_url ?? ''
			});
			setImageMethod(product.image_url && !product.image_url.startsWith('http') ? 'upload' : 'url');
		} else {
			setForm(EMPTY_FORM);
			setImageMethod('url');
		}
	}, [open, product]);

	const uploadMutation = useMutation({
		mutationFn: (file: File) => api.uploadProductImage(file),
		onSuccess: (result) => {
			setForm((prev) => ({ ...prev, imageUrl: result.image_url }));
			toast.success('Gambar terunggah');
		},
		onError: (error) => {
			toast.error(error instanceof ApiError ? error.message : 'Gambar gagal diunggah');
		}
	});

	const saveMutation = useMutation({
		mutationFn: (payload: ProductInput) =>
			product ? api.updateProduct(product.id, payload) : api.createProduct(payload),
		onSuccess: () => {
			toast.success(product ? 'Produk diperbarui' : 'Produk ditambahkan');
			void queryClient.invalidateQueries({ queryKey: queryKeys.adminProducts });
			// Katalog siswa memakai cache terpisah; tanpa ini harga/stok lama bisa tampil.
			void queryClient.invalidateQueries({ queryKey: queryKeys.products });
			onClose();
		},
		onError: (error) => {
			if (error instanceof ApiError) {
				setServerError({ code: error.code, message: error.message });
				toast.error('Produk gagal disimpan');
			} else {
				setServerError({ code: 'UNKNOWN', message: 'Terjadi kesalahan. Coba lagi.' });
			}
		}
	});

	const update = (key: keyof FormState, value: string) => {
		setForm((prev) => ({ ...prev, [key]: value }));
		if (errors[key]) {
			setErrors((prev) => {
				const next = { ...prev };
				delete next[key];
				return next;
			});
		}
	};

	const handleSubmit = () => {
		setServerError(null);
		const allowedDomains = policy?.allowed_domains ?? [];
		const trimmedImageUrl = form.imageUrl.trim();
		// Bila policy belum termuat (lambat/gagal), jangan menolak URL valid secara salah:
		// server tetap menegakkan allowlist saat URL dipakai.
		if (policy && trimmedImageUrl && !isAllowedImageUrl(trimmedImageUrl, allowedDomains)) {
			setErrors((prev) => ({ ...prev, image_url: 'URL gambar harus dari domain yang diizinkan' }));
			return;
		}

		const result = productInputSchema.safeParse({
			code: form.code,
			name: form.name,
			price: form.price,
			stock: form.stock,
			category: form.category,
			image_url: trimmedImageUrl || null
		});
		if (!result.success) {
			const fieldErrors = toFieldErrors(result.error);
			setErrors(fieldErrors);
			const firstKey = Object.keys(fieldErrors)[0];
			if (firstKey)
				document.getElementById(`produk-${firstKey === 'image_url' ? 'gambar' : firstKey}`)?.focus();
			return;
		}
		saveMutation.mutate(result.data);
	};

	const busy = saveMutation.isPending || uploadMutation.isPending;

	return (
		<Modal
			open={open}
			onClose={onClose}
			title={product ? 'Edit produk' : 'Tambah produk'}
			description={product ? `Ubah data ${product.name}.` : 'Barang baru langsung tampil di katalog.'}
			size="lg"
			footer={
				<>
					<Button variant="secondary" onClick={onClose} disabled={busy}>
						Batal
					</Button>
					<Button
						onClick={handleSubmit}
						loading={saveMutation.isPending}
						loadingLabel="Menyimpan"
						disabled={busy && !saveMutation.isPending}
					>
						{product ? 'Perbarui produk' : 'Simpan produk'}
					</Button>
				</>
			}
		>
			<div className="grid gap-3.5 sm:grid-cols-2">
				<Field
					htmlFor="produk-code"
					label="Kode produk"
					required
					error={errors['code']}
					hint="Huruf, angka, tanda hubung."
				>
					<Input
						id="produk-code"
						value={form.code}
						onChange={(event) => update('code', event.target.value.toUpperCase())}
						placeholder="P001"
						maxLength={LIMITS.MAX_PRODUCT_CODE}
						className="font-mono"
					/>
				</Field>
				<Field htmlFor="produk-category" label="Kategori" required error={errors['category']}>
					<Input
						id="produk-category"
						list="kategori-produk"
						value={form.category}
						onChange={(event) => update('category', event.target.value)}
						maxLength={LIMITS.MAX_PRODUCT_CATEGORY}
					/>
				</Field>
				<datalist id="kategori-produk">
					{suggestedCategories.map((category) => (
						<option key={category} value={category} />
					))}
				</datalist>
				<Field
					htmlFor="produk-name"
					label="Nama produk"
					required
					error={errors['name']}
					className="sm:col-span-2"
				>
					<Input
						id="produk-name"
						value={form.name}
						onChange={(event) => update('name', event.target.value)}
						maxLength={LIMITS.MAX_PRODUCT_NAME}
						placeholder="Contoh: Buku Tulis 58 Lembar"
					/>
				</Field>
				<Field htmlFor="produk-price" label="Harga (Rp)" required error={errors['price']}>
					<Input
						id="produk-price"
						type="number"
						inputMode="numeric"
						min={0}
						max={LIMITS.MAX_PRODUCT_PRICE}
						value={form.price}
						onChange={(event) => update('price', event.target.value)}
						placeholder="3000"
					/>
				</Field>
				<Field
					htmlFor="produk-stock"
					label="Stok fisik"
					required
					error={errors['stock']}
					hint="Reservasi pesanan dihitung server."
				>
					<Input
						id="produk-stock"
						type="number"
						inputMode="numeric"
						min={0}
						max={LIMITS.MAX_PRODUCT_STOCK}
						value={form.stock}
						onChange={(event) => update('stock', event.target.value)}
						placeholder="20"
					/>
				</Field>

				<div className="sm:col-span-2">
					<p className="mb-1.5 text-sm font-medium text-text">Gambar produk</p>
					<div className="flex gap-2">
						<button
							type="button"
							onClick={() => setImageMethod('url')}
							aria-pressed={imageMethod === 'url'}
							className={cn(
								'h-9 rounded-control border px-3 text-sm font-medium transition-colors',
								imageMethod === 'url'
									? 'border-primary bg-primary-soft text-primary-text'
									: 'border-border-strong text-text'
							)}
						>
							URL eksternal
						</button>
						<button
							type="button"
							onClick={() => setImageMethod('upload')}
							aria-pressed={imageMethod === 'upload'}
							className={cn(
								'h-9 rounded-control border px-3 text-sm font-medium transition-colors',
								imageMethod === 'upload'
									? 'border-primary bg-primary-soft text-primary-text'
									: 'border-border-strong text-text'
							)}
						>
							Unggah file
						</button>
					</div>

					<div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_120px] sm:items-start">
						{imageMethod === 'url' ? (
							<Field
								htmlFor="produk-gambar"
								label="URL gambar"
								error={errors['image_url']}
								hint={`Domain diizinkan: ${(policy?.allowed_domains ?? []).join(', ') || 'memuat…'}`}
							>
								<Input
									id="produk-gambar"
									inputMode="url"
									value={form.imageUrl}
									onChange={(event) => update('imageUrl', event.target.value)}
									placeholder="https://images.pexels.com/…"
								/>
							</Field>
						) : (
							<FileDropzone
								label="Unggah gambar produk"
								hint={`JPG/PNG/WebP, maksimal ${Math.round(LIMITS.PRODUCT_IMAGE_MAX_BYTES / (1024 * 1024))} MB`}
								maxBytes={LIMITS.PRODUCT_IMAGE_MAX_BYTES}
								onFile={(file) => uploadMutation.mutate(file)}
								disabled={uploadMutation.isPending}
							/>
						)}
						<div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-control border border-border bg-surface-muted">
							{form.imageUrl ? (
								<img
									src={form.imageUrl}
									alt="Pratinjau gambar produk"
									width={112}
									height={112}
									className="h-full w-full object-cover"
								/>
							) : (
								<ImageOff
									aria-hidden="true"
									className="h-6 w-6 text-text-subtle"
									strokeWidth={1.5}
								/>
							)}
						</div>
					</div>
					{uploadMutation.isPending ? (
						<p className="mt-1 inline-flex items-center gap-1.5 text-xs text-text-muted">
							<Upload aria-hidden="true" className="h-3.5 w-3.5" />
							Mengunggah gambar ke server…
						</p>
					) : null}
				</div>
			</div>

			{serverError ? (
				<Alert
					tone="danger"
					title={serverError.code === 'CONFLICT' ? 'Perubahan ditolak' : 'Gagal menyimpan'}
					className="mt-3"
				>
					{serverError.message}
					{serverError.code === 'CONFLICT' ? (
						<p className="mt-1">
							Produk ini masih punya reservasi aktif, atau kode/nama sudah dipakai.
						</p>
					) : null}
				</Alert>
			) : null}
		</Modal>
	);
}
