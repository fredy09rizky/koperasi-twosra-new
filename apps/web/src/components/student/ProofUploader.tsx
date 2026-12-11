import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { api, ApiError } from '../../lib/api';
import { queryKeys } from '../../lib/query';
import { playSound } from '../../lib/sound';
import { useToast } from '../../lib/toast';
import { Alert } from '../ui/Alert';
import { FileDropzone } from '../ui/FileDropzone';

/**
 * Unggah bukti pembayaran (multipart `proof`) dengan progres dan validasi klien.
 * Dipakai saat MENUNGGU_PEMBAYARAN, DITOLAK, dan MENUNGGU_VERIFIKASI (ganti bukti).
 */
export function ProofUploader({
	token,
	title,
	hint,
	disabled = false,
	onUploaded
}: {
	token: string;
	title?: string;
	hint?: string;
	disabled?: boolean;
	onUploaded?: () => void;
}) {
	const toast = useToast();
	const queryClient = useQueryClient();
	const [progress, setProgress] = useState<number | undefined>(undefined);
	const [resetToken, setResetToken] = useState(0);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);

	const mutation = useMutation({
		mutationFn: (file: File) => api.uploadProof(token, file, setProgress),
		onSuccess: () => {
			setProgress(undefined);
			setResetToken((value) => value + 1);
			setErrorMessage(null);
			playSound('success');
			toast.success('Bukti terkirim, menunggu verifikasi');
			void queryClient.invalidateQueries({ queryKey: queryKeys.order(token) });
			onUploaded?.();
		},
		onError: (error) => {
			setProgress(undefined);
			if (error instanceof ApiError) {
				setErrorMessage(error.message);
				toast.error(error.message);
			} else {
				setErrorMessage('Bukti gagal diunggah. Coba lagi.');
				toast.error('Bukti gagal diunggah');
			}
			playSound('failed');
		}
	});

	return (
		<div className="space-y-2">
			{title ? (
				<div className="flex items-center gap-1.5">
					<Upload aria-hidden="true" className="h-4 w-4 text-primary" strokeWidth={1.75} />
					<h3 className="text-base font-semibold text-text">{title}</h3>
				</div>
			) : null}
			<FileDropzone
				label={mutation.isPending ? 'Mengunggah bukti…' : 'Pilih atau seret foto bukti'}
				hint={hint ?? 'JPG/PNG/WebP, maksimal 3 MB'}
				disabled={disabled || mutation.isPending}
				progress={progress}
				resetToken={resetToken}
				onFile={(file) => {
					setErrorMessage(null);
					setProgress(0);
					mutation.mutate(file);
				}}
			/>
			{errorMessage ? (
				<Alert tone="danger" title="Unggahan gagal">
					{errorMessage}
				</Alert>
			) : null}
		</div>
	);
}
