import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, ShoppingBasket, Store } from 'lucide-react';
import {
	CUSTOMER_CLASSES,
	LIMITS,
	PICKUP_SLOTS,
	addDaysIsoDate,
	createOrderSchema,
	diffIsoDays,
	formatRupiah,
	formatWibDate,
	toFieldErrors,
	todayWib
} from '@koperasi/shared';
import type { CreateOrderInput, PickupSlotId } from '@koperasi/shared';
import { ApiError, api } from '../../lib/api';
import { useCart } from '../../lib/cart';
import { saveLastOrder } from '../../lib/order-cache';
import { queryKeys } from '../../lib/query';
import { useToast } from '../../lib/toast';
import { Alert } from '../../components/ui/Alert';
import { Button, buttonClass } from '../../components/ui/Button';
import { Card, CardHeader, Perforation, ReceiptRow } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Field } from '../../components/ui/Field';
import { Input } from '../../components/ui/Input';
import { Money } from '../../components/ui/Money';
import { PageHeader } from '../../components/ui/PageHeader';
import { Select } from '../../components/ui/Select';
import { Stepper } from '../../components/ui/Stepper';

const STEPS = ['Keranjang', 'Data', 'Bayar', 'Bukti'] as const;

const FIELD_IDS: Record<string, string> = {
	'customer.name': 'checkout-name',
	'customer.class': 'checkout-class',
	'customer.wa_number': 'checkout-wa',
	'customer.pickup_date': 'checkout-date',
	'customer.pickup_slot': 'checkout-slot',
	items: 'checkout-items'
};

type StockConflict = { code: string; name: string; available?: number };

function extractStockConflicts(details: Record<string, unknown>): StockConflict[] {
	const raw = details['products'] ?? details['conflicts'] ?? details['stock_conflicts'];
	if (!Array.isArray(raw)) return [];
	const conflicts: StockConflict[] = [];
	for (const entry of raw) {
		if (typeof entry !== 'object' || entry === null) continue;
		const record = entry as Record<string, unknown>;
		const code =
			typeof record['code'] === 'string'
				? record['code']
				: typeof record['product_code'] === 'string'
					? record['product_code']
					: null;
		const name =
			typeof record['name'] === 'string'
				? record['name']
				: typeof record['product_name'] === 'string'
					? record['product_name']
					: null;
		if (!code && !name) continue;
		const availableRaw = record['available_stock'] ?? record['available'];
		conflicts.push({
			code: code ?? '-',
			name: name ?? code ?? 'Produk',
			available: typeof availableRaw === 'number' ? availableRaw : undefined
		});
	}
	return conflicts;
}

function parseConflictCodes(message: string): StockConflict[] {
	const match = /untuk:\s*([^.]+)/i.exec(message);
	if (!match?.[1]) return [];
	return match[1]
		.split(',')
		.map((code) => code.trim())
		.filter(Boolean)
		.map((code) => ({ code, name: code }));
}

function focusFirstError(errors: Record<string, string>): void {
	const firstKey = Object.keys(errors)[0];
	if (!firstKey) return;
	const id = FIELD_IDS[firstKey];
	if (!id) return;
	const element = document.getElementById(id);
	element?.focus();
	element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/** Checkout: data pemesan + jadwal pengambilan; total akhir ditentukan server. */
export function CheckoutPage() {
	const { lines, subtotal, clear } = useCart();
	const navigate = useNavigate();
	const toast = useToast();
	const queryClient = useQueryClient();

	const {
		data: store,
		isLoading: isStoreLoading,
		isError: storeError,
		refetch: refetchStore
	} = useQuery({
		queryKey: queryKeys.store,
		queryFn: api.store,
		staleTime: 60_000
	});

	const today = todayWib();
	const maxDate = addDaysIsoDate(today, LIMITS.PICKUP_MAX_DAYS_AHEAD);
	const dateOptions = useMemo(
		() =>
			Array.from({ length: LIMITS.PICKUP_MAX_DAYS_AHEAD + 1 }, (_, index) =>
				addDaysIsoDate(today, index)
			),
		[today]
	);

	const [form, setForm] = useState({
		name: '',
		class: '',
		wa_number: '',
		pickup_date: today,
		pickup_slot: 'ISTIRAHAT_1' as PickupSlotId
	});
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [isSubmitted, setIsSubmitted] = useState(false);
	const [serverError, setServerError] = useState<{
		code: string;
		message: string;
		conflicts?: StockConflict[];
	} | null>(null);

	const storeOpen = store?.open === true;
	const belowMinimum = subtotal < LIMITS.MIN_ORDER_TOTAL;
	const cartEmpty = lines.length === 0;

	const update = (key: keyof typeof form, value: string) => {
		setForm((prev) => ({ ...prev, [key]: value }));
		if (errors[`customer.${key}`]) {
			setErrors((prev) => {
				const next = { ...prev };
				delete next[`customer.${key}`];
				return next;
			});
		}
	};

	const mutation = useMutation({
		mutationFn: (payload: CreateOrderInput) => api.createOrder(payload),
		onSuccess: (data) => {
			setIsSubmitted(true);
			saveLastOrder(data.order);
			// Pakai respons POST sendiri agar kartu QR langsung tampil tanpa menunggu GET.
			queryClient.setQueryData(queryKeys.order(data.order.lookup_token), {
				...data.order,
				payment: data.payment
			});
			clear(true);
			toast.success('Pesanan dibuat');
			navigate(`/pesanan/${data.order.lookup_token}`, { replace: true });
		},
		onError: (error) => {
			if (!(error instanceof ApiError)) {
				toast.error('Terjadi kesalahan. Coba lagi.');
				return;
			}
			if (error.code === 'STORE_CLOSED') {
				setServerError({
					code: error.code,
					message: 'Koperasi baru saja ditutup. Coba lagi saat buka.'
				});
				void refetchStore();
				return;
			}
			if (error.code === 'STOCK_INSUFFICIENT') {
				const conflicts = extractStockConflicts(error.details);
				setServerError({
					code: error.code,
					message: error.fieldErrors['items'] ?? error.message,
					conflicts: conflicts.length > 0 ? conflicts : parseConflictCodes(error.message)
				});
				void queryClient.invalidateQueries({ queryKey: queryKeys.products });
				return;
			}
			if (error.code === 'PAYMENT_NOT_CONFIGURED') {
				setServerError({
					code: error.code,
					message: 'Pembayaran QRIS belum diatur admin. Hubungi admin koperasi.'
				});
				return;
			}
			if (error.code === 'VALIDATION_ERROR') {
				setErrors((prev) => ({ ...prev, ...error.fieldErrors }));
				setServerError({ code: error.code, message: error.message });
				return;
			}
			toast.error(error.message);
		}
	});

	const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setServerError(null);

		const payload = {
			customer: {
				name: form.name,
				class: form.class,
				wa_number: form.wa_number,
				pickup_date: form.pickup_date,
				pickup_slot: form.pickup_slot
			},
			items: lines.map((line) => ({ code: line.code, quantity: line.quantity }))
		};

		const result = createOrderSchema.safeParse(payload);
		if (!result.success) {
			const fieldErrors = toFieldErrors(result.error);
			setErrors(fieldErrors);
			focusFirstError(fieldErrors);
			return;
		}

		const dayOffset = diffIsoDays(today, result.data.customer.pickup_date);
		if (dayOffset < 0 || dayOffset > LIMITS.PICKUP_MAX_DAYS_AHEAD) {
			const message = `Tanggal pengambilan harus antara hari ini dan ${formatWibDate(maxDate)}.`;
			setErrors({ 'customer.pickup_date': message });
			focusFirstError({ 'customer.pickup_date': message });
			return;
		}

		mutation.mutate(result.data);
	};

	if (cartEmpty && !mutation.isPending && !isSubmitted) {
		return (
			<div className="container-page py-8">
				<PageHeader title="Checkout" back={{ to: '/', label: 'Kembali ke katalog' }} />
				<EmptyState
					icon={<ShoppingBasket aria-hidden="true" className="h-5 w-5" strokeWidth={1.5} />}
					title="Keranjang masih kosong"
					description="Tambahkan barang dulu sebelum mengisi data pesanan."
					action={
						<Link to="/" className={buttonClass({ variant: 'primary' })}>
							Mulai belanja
						</Link>
					}
				/>
			</div>
		);
	}

	// Selama status toko belum diketahui, jangan tampilkan "tutup" atau aktifkan tombol.
	const submitDisabledReason = isStoreLoading
		? 'Memuat status toko…'
		: !storeOpen
			? storeError
				? 'Status toko belum pasti. Muat ulang halaman.'
				: 'Koperasi sedang tutup.'
			: belowMinimum
				? `Minimal pesanan ${formatRupiah(LIMITS.MIN_ORDER_TOTAL)} sebelum kode unik.`
				: null;

	return (
		<div className="container-page py-5 sm:py-7">
			<PageHeader
				title="Checkout"
				description="Isi data pemesan dan jadwal pengambilan."
				back={{ to: '/', label: 'Kembali ke katalog' }}
			/>
			<Stepper steps={STEPS} current={1} />

			{isStoreLoading ? (
				<Alert tone="info" title="Memuat status toko…" className="mt-4">
					Sedang memeriksa apakah koperasi menerima pesanan.
				</Alert>
			) : !storeOpen ? (
				<Alert
					tone="warning"
					title={storeError ? 'Status toko belum bisa dimuat' : 'Koperasi sedang tutup'}
					className="mt-4"
				>
					Checkout baru bisa dilakukan saat koperasi buka. Keranjangmu tetap tersimpan.
				</Alert>
			) : null}

			<div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
				<form onSubmit={handleSubmit} noValidate className="space-y-4">
					<Card padding="lg" as="section">
						<CardHeader
							title="Data pemesan"
							description="Dipakai admin saat menyiapkan pesanan."
						/>
						<div className="mt-4 grid gap-3.5 sm:grid-cols-2">
							<Field
								htmlFor="checkout-name"
								label="Nama lengkap"
								required
								error={errors['customer.name']}
								className="sm:col-span-2"
							>
								<Input
									autoComplete="name"
									maxLength={LIMITS.MAX_CUSTOMER_NAME}
									placeholder="Contoh: Ahmad Fauzi"
									value={form.name}
									onChange={(event) => update('name', event.target.value)}
								/>
							</Field>
							<Field
								htmlFor="checkout-class"
								label="Kelas"
								required
								error={errors['customer.class']}
							>
								<Select
									value={form.class}
									onChange={(event) => update('class', event.target.value)}
								>
									<option value="">Pilih kelas</option>
									{CUSTOMER_CLASSES.map((item) => (
										<option key={item} value={item}>
											{item}
										</option>
									))}
								</Select>
							</Field>
							<Field
								htmlFor="checkout-wa"
								label="Nomor WhatsApp"
								required
								error={errors['customer.wa_number']}
								hint="Contoh: 081234567890"
							>
								<Input
									type="tel"
									inputMode="tel"
									autoComplete="tel"
									placeholder="08xxxxxxxxxx"
									value={form.wa_number}
									onChange={(event) => update('wa_number', event.target.value)}
								/>
							</Field>
						</div>
					</Card>

					<Card padding="lg" as="section">
						<CardHeader
							title="Jadwal pengambilan"
							description="Ambil di koperasi sekolah saat jam istirahat."
						/>
						<div className="mt-4 grid gap-3.5 sm:grid-cols-2">
							<Field
								htmlFor="checkout-date"
								label="Tanggal"
								required
								error={errors['customer.pickup_date']}
							>
								<Select
									value={form.pickup_date}
									onChange={(event) => update('pickup_date', event.target.value)}
								>
									{dateOptions.map((date, index) => (
										<option key={date} value={date}>
											{index === 0
												? `Hari ini · ${formatWibDate(date)}`
												: index === 1
													? `Besok · ${formatWibDate(date)}`
													: formatWibDate(date)}
										</option>
									))}
								</Select>
							</Field>
							<Field
								htmlFor="checkout-slot"
								label="Jam istirahat"
								required
								error={errors['customer.pickup_slot']}
							>
								<Select
									value={form.pickup_slot}
									onChange={(event) => update('pickup_slot', event.target.value)}
								>
									{PICKUP_SLOTS.map((slot) => (
										<option key={slot.id} value={slot.id}>
											{slot.label} · {slot.time}
										</option>
									))}
								</Select>
							</Field>
						</div>
					</Card>

					{errors['items'] ? <Alert tone="danger">{errors['items']}</Alert> : null}

					{serverError ? (
						<Alert tone="danger" title={serverError.message}>
							{serverError.code === 'STOCK_INSUFFICIENT' ? (
								<div className="mt-2">
									{serverError.conflicts && serverError.conflicts.length > 0 ? (
										<ul className="list-disc space-y-0.5 pl-4">
											{serverError.conflicts.map((conflict) => (
												<li key={`${conflict.code}-${conflict.name}`}>
													{conflict.name} ({conflict.code})
													{typeof conflict.available === 'number'
														? ` · tersisa ${conflict.available}`
														: ''}
												</li>
											))}
										</ul>
									) : (
										<p>Sebagian stok baru saja berkurang.</p>
									)}
									<Link
										to="/"
										className={buttonClass({
											variant: 'secondary',
											size: 'sm',
											className: 'mt-2'
										})}
									>
										Kembali ke keranjang
									</Link>
								</div>
							) : null}
						</Alert>
					) : null}

					<div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
						<Link to="/" className={buttonClass({ variant: 'ghost' })}>
							<ArrowLeft aria-hidden="true" className="h-4 w-4" />
							Tambah barang lagi
						</Link>
						<Button
							type="submit"
							size="lg"
							loading={mutation.isPending}
							loadingLabel="Memproses pesanan"
							disabled={submitDisabledReason !== null}
							icon={<CheckCircle2 aria-hidden="true" className="h-4 w-4" />}
						>
							Kirim pesanan
						</Button>
					</div>
					{submitDisabledReason ? (
						<p className="text-xs text-text-muted sm:text-right">{submitDisabledReason}</p>
					) : null}
				</form>

				<Card padding="lg" as="section" className="lg:sticky lg:top-20">
					<CardHeader title="Ringkasan pesanan" />
					<ul className="mt-3 divide-y divide-border">
						{lines.map((line) => (
							<li
								key={line.code}
								className="flex items-start justify-between gap-3 py-2.5 text-sm"
							>
								<div className="min-w-0">
									<p className="clamp-2 font-medium text-text">{line.name}</p>
									<p className="text-xs text-text-muted">
										{line.quantity} × <Money amount={line.price} size="xs" muted />
									</p>
								</div>
								<Money amount={line.price * line.quantity} size="sm" strong />
							</li>
						))}
					</ul>
					<Perforation />
					<div className="space-y-1.5">
						<ReceiptRow label="Subtotal">
							<Money amount={subtotal} size="sm" mono />
						</ReceiptRow>
						<ReceiptRow label="Kode unik">
							<span className="text-xs text-text-muted">1–99, ditambahkan server</span>
						</ReceiptRow>
					</div>
					<Alert tone="info" className="mt-3">
						Total yang harus dibayar muncul setelah pesanan dibuat, bukan dihitung di HP.
					</Alert>
					{belowMinimum ? (
						<Alert tone="warning" className="mt-3" title="Subtotal belum cukup">
							Minimal pesanan {formatRupiah(LIMITS.MIN_ORDER_TOTAL)} sebelum kode unik.
						</Alert>
					) : null}
					<p className="mt-3 flex items-center gap-1.5 text-xs text-text-muted">
						<Store aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
						Pesanan hanya sah setelah pembayaran diverifikasi admin.
					</p>
				</Card>
			</div>
		</div>
	);
}
