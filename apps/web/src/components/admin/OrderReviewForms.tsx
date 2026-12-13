import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { approvePaymentSchema, formatRupiah, rejectPaymentSchema, toFieldErrors } from '@koperasi/shared';
import type { AdminOrderDetailDto } from '@koperasi/shared';
import { ApiError, api } from '../../lib/api';
import { queryKeys } from '../../lib/query';
import { useToast } from '../../lib/toast';
import { cn } from '../../lib/cn';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Field } from '../ui/Field';
import { Input } from '../ui/Input';
import { Money } from '../ui/Money';
import { Textarea } from '../ui/Textarea';

type ConflictState = { message: string; code: string } | null;

function describeError(error: unknown): ConflictState {
	if (error instanceof ApiError) {
		if (error.code === 'AMOUNT_MISMATCH') {
			return {
				code: error.code,
				message:
					'Nominal yang diterima berbeda dari tagihan. Centang konfirmasi selisih untuk tetap menyetujui.'
			};
		}
		if (error.code === 'INVALID_ORDER_STATUS' || error.code === 'CONFLICT') {
			return {
				code: error.code,
				message: 'Status pesanan sudah berubah. Muat ulang halaman lalu cek lagi.'
			};
		}
		return { code: error.code, message: error.message };
	}
	return { code: 'UNKNOWN', message: 'Terjadi kesalahan. Coba lagi.' };
}

/** Form persetujuan pembayaran: nominal diterima + catatan + konfirmasi selisih. */
export function ApproveForm({ order, disabled = false }: { order: AdminOrderDetailDto; disabled?: boolean }) {
	const toast = useToast();
	const queryClient = useQueryClient();
	const [amount, setAmount] = useState(String(order.total_amount));
	const [note, setNote] = useState('');
	const [override, setOverride] = useState(false);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [conflict, setConflict] = useState<ConflictState>(null);

	const mismatch = Number(amount) !== order.total_amount;

	const mutation = useMutation({
		mutationFn: (payload: { verified_amount: number; note?: string; override_mismatch?: boolean }) =>
			api.approveOrder(order.id, payload),
		onSuccess: () => {
			setConflict(null);
			toast.success('Pembayaran disetujui');
			void queryClient.invalidateQueries({ queryKey: queryKeys.adminOrder(order.id) });
			void queryClient.invalidateQueries({ queryKey: queryKeys.adminOrdersAll });
		},
		onError: (error) => {
			setConflict(describeError(error));
			toast.error('Gagal menyetujui pembayaran');
		}
	});

	const handleSubmit = () => {
		setConflict(null);
		if (!amount.trim()) {
			setErrors({ verified_amount: 'Nominal diterima wajib diisi' });
			document.getElementById('verified-amount')?.focus();
			return;
		}
		const result = approvePaymentSchema.safeParse({
			verified_amount: amount,
			note: note.trim() ? note.trim() : undefined,
			override_mismatch: override
		});
		if (!result.success) {
			setErrors(toFieldErrors(result.error));
			return;
		}
		if (mismatch && !override) {
			setConflict({
				code: 'AMOUNT_MISMATCH',
				message:
					'Nominal yang diterima berbeda dari tagihan. Centang konfirmasi selisih untuk tetap menyetujui.'
			});
			return;
		}
		setErrors({});
		mutation.mutate(result.data);
	};

	return (
		<div className="space-y-3">
			<Field
				htmlFor="verified-amount"
				label="Nominal diterima"
				hint={`Tagihan ${formatRupiah(order.total_amount)}`}
				error={errors['verified_amount']}
			>
				<Input
					id="verified-amount"
					inputMode="numeric"
					type="number"
					min={0}
					value={amount}
					onChange={(event) => {
						setAmount(event.target.value);
						setOverride(false);
					}}
				/>
			</Field>

			<div
				className={cn(
					'flex items-center justify-between rounded-control border px-3 py-2 text-sm',
					mismatch
						? 'border-warning/40 bg-warning-soft text-warning'
						: 'border-border bg-surface-muted text-text-muted'
				)}
			>
				<span>Selisih</span>
				<Money amount={Number(amount) - order.total_amount} size="sm" strong />
			</div>

			{mismatch ? (
				<label className="flex items-start gap-2 text-sm text-text">
					<input
						type="checkbox"
						checked={override}
						onChange={(event) => setOverride(event.target.checked)}
						className="mt-0.5 h-4 w-4 rounded border-border-strong accent-[var(--color-primary)]"
					/>
					<span>Saya sudah memeriksa selisih dan tetap menyetujui pembayaran ini.</span>
				</label>
			) : null}

			<Field htmlFor="approve-note" label="Catatan (opsional)" error={errors['note']}>
				<Textarea
					id="approve-note"
					rows={2}
					value={note}
					onChange={(event) => setNote(event.target.value)}
					placeholder="Contoh: pembayaran sesuai mutasi QRIS"
				/>
			</Field>

			{conflict ? <Alert tone="danger" title={conflict.message} /> : null}

			<Button
				variant="primary"
				block
				loading={mutation.isPending}
				loadingLabel="Menyetujui"
				disabled={disabled}
				onClick={handleSubmit}
				icon={<Check aria-hidden="true" className="h-4 w-4" />}
			>
				Setujui pembayaran
			</Button>
		</div>
	);
}

/** Form penolakan: alasan wajib, catatan opsional. */
export function RejectForm({ order, disabled = false }: { order: AdminOrderDetailDto; disabled?: boolean }) {
	const toast = useToast();
	const queryClient = useQueryClient();
	const [reason, setReason] = useState('');
	const [note, setNote] = useState('');
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [conflict, setConflict] = useState<ConflictState>(null);

	const mutation = useMutation({
		mutationFn: (payload: { reason: string; note?: string }) => api.rejectOrder(order.id, payload),
		onSuccess: () => {
			setConflict(null);
			setReason('');
			setNote('');
			toast.success('Pembayaran ditolak, siswa bisa unggah ulang');
			void queryClient.invalidateQueries({ queryKey: queryKeys.adminOrder(order.id) });
			void queryClient.invalidateQueries({ queryKey: queryKeys.adminOrdersAll });
		},
		onError: (error) => {
			setConflict(describeError(error));
			toast.error('Gagal menolak pembayaran');
		}
	});

	const handleSubmit = () => {
		setConflict(null);
		const result = rejectPaymentSchema.safeParse({ reason, note: note.trim() ? note.trim() : undefined });
		if (!result.success) {
			const fieldErrors = toFieldErrors(result.error);
			setErrors(fieldErrors);
			const firstId = fieldErrors['reason'] ? 'reject-reason' : 'reject-note';
			document.getElementById(firstId)?.focus();
			return;
		}
		setErrors({});
		mutation.mutate(result.data);
	};

	return (
		<div className="space-y-3">
			<Field
				htmlFor="reject-reason"
				label="Alasan penolakan"
				required
				error={errors['reason']}
				hint="Dilihat siswa di halaman status pesanan."
			>
				<Textarea
					id="reject-reason"
					rows={2}
					value={reason}
					onChange={(event) => setReason(event.target.value)}
					placeholder="Contoh: nominal belum masuk atau bukti tidak jelas"
				/>
			</Field>
			<Field htmlFor="reject-note" label="Catatan internal (opsional)" error={errors['note']}>
				<Textarea
					id="reject-note"
					rows={2}
					value={note}
					onChange={(event) => setNote(event.target.value)}
				/>
			</Field>
			{conflict ? <Alert tone="danger" title={conflict.message} /> : null}
			<Button
				variant="dangerOutline"
				block
				loading={mutation.isPending}
				loadingLabel="Menolak"
				disabled={disabled}
				onClick={handleSubmit}
				icon={<X aria-hidden="true" className="h-4 w-4" />}
			>
				Tolak pembayaran
			</Button>
		</div>
	);
}

/** Tombol tandai sudah diambil (satu arah, final). */
export function PickupAction({
	order,
	disabled = false
}: {
	order: AdminOrderDetailDto;
	disabled?: boolean;
}) {
	const toast = useToast();
	const queryClient = useQueryClient();
	const [confirmOpen, setConfirmOpen] = useState(false);

	const mutation = useMutation({
		mutationFn: () => api.pickupOrder(order.id),
		onSuccess: () => {
			setConfirmOpen(false);
			toast.success('Pesanan ditandai sudah diambil');
			void queryClient.invalidateQueries({ queryKey: queryKeys.adminOrder(order.id) });
			void queryClient.invalidateQueries({ queryKey: queryKeys.adminOrdersAll });
		},
		onError: (error) => {
			setConfirmOpen(false);
			toast.error(error instanceof ApiError ? error.message : 'Gagal menandai pengambilan');
		}
	});

	return (
		<>
			<Button variant="primary" block disabled={disabled} onClick={() => setConfirmOpen(true)}>
				Tandai sudah diambil
			</Button>
			<p className="mt-1.5 text-xs text-text-muted">
				Status final; tidak bisa dikembalikan ke belum diambil.
			</p>
			<ConfirmDialog
				open={confirmOpen}
				title="Tandai sudah diambil?"
				message={`Pesanan ${order.id} atas nama ${order.customer_name} akan ditandai SUDAH_DIAMBIL. Tindakan ini final.`}
				confirmLabel="Ya, sudah diambil"
				loading={mutation.isPending}
				onCancel={() => setConfirmOpen(false)}
				onConfirm={() => mutation.mutate()}
			/>
		</>
	);
}
