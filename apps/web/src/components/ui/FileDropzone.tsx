import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { ImagePlus, LoaderCircle, X } from 'lucide-react';
import { LIMITS, MIME_EXTENSIONS, PROOF_MIME_TYPES } from '@koperasi/shared';
import { cn } from '../../lib/cn';
import { IconButton } from './IconButton';

function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function extensionFor(file: File): string {
	return MIME_EXTENSIONS[file.type] ?? 'jpg';
}

/**
 * Dropzone unggah gambar (bukti bayar / gambar produk / foto QRIS).
 * Validasi tipe & ukuran dilakukan di klien; server tetap memeriksa magic bytes.
 */
export function FileDropzone({
	label,
	hint,
	onFile,
	onClear,
	progress,
	disabled = false,
	maxBytes = LIMITS.PROOF_MAX_BYTES,
	accept = PROOF_MIME_TYPES,
	resetToken = 0,
	className
}: {
	label: string;
	hint?: string;
	onFile: (file: File) => void;
	onClear?: () => void;
	/** 0–100 saat unggahan berjalan; `undefined` bila tidak mengunggah. */
	progress?: number;
	disabled?: boolean;
	maxBytes?: number;
	accept?: readonly string[];
	resetToken?: number;
	className?: string;
}) {
	const inputId = useId();
	const inputRef = useRef<HTMLInputElement>(null);
	const [selected, setSelected] = useState<File | null>(null);
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [isDragging, setIsDragging] = useState(false);

	useEffect(() => {
		if (resetToken === 0) return;
		setSelected(null);
		setError(null);
		if (inputRef.current) inputRef.current.value = '';
	}, [resetToken]);

	useEffect(() => {
		if (!selected) {
			setPreviewUrl(null);
			return;
		}
		const url = URL.createObjectURL(selected);
		setPreviewUrl(url);
		return () => URL.revokeObjectURL(url);
	}, [selected]);

	const handleFile = (file: File | undefined) => {
		if (!file) return;
		if (!accept.includes(file.type)) {
			setError('Format harus JPG, PNG, atau WebP');
			return;
		}
		if (file.size > maxBytes) {
			setError(`Ukuran file maksimal ${formatFileSize(maxBytes)}`);
			return;
		}
		setError(null);
		setSelected(file);
		onFile(file);
	};

	const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
		handleFile(event.target.files?.[0]);
	};

	const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
		event.preventDefault();
		setIsDragging(false);
		if (disabled) return;
		handleFile(event.dataTransfer.files?.[0]);
	};

	const handleRemove = () => {
		setSelected(null);
		setError(null);
		if (inputRef.current) inputRef.current.value = '';
		onClear?.();
	};

	return (
		<div className={cn('grid gap-1.5', className)}>
			{selected && previewUrl ? (
				<div className="rounded-control border border-border bg-surface p-2">
					<div className="flex items-start gap-3">
						<img
							src={previewUrl}
							alt={`Pratinjau ${selected.name}`}
							width={72}
							height={72}
							className="h-16 w-16 shrink-0 rounded-sm border border-border object-cover"
						/>
						<div className="min-w-0 flex-1">
							<p className="truncate text-sm font-medium text-text">{selected.name}</p>
							<p className="text-xs text-text-muted">
								{formatFileSize(selected.size)} · {extensionFor(selected).toUpperCase()}
							</p>
							{typeof progress === 'number' ? (
								<div className="mt-2">
									<div
										className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
										role="progressbar"
										aria-valuenow={progress}
										aria-valuemin={0}
										aria-valuemax={100}
										aria-label="Progres unggahan"
									>
										<div
											className="h-full rounded-full bg-primary transition-[width] duration-150"
											style={{ width: `${progress}%` }}
										/>
									</div>
									<p className="mt-1 inline-flex items-center gap-1 text-xs text-text-muted">
										{progress < 100 ? (
											<>
												<LoaderCircle
													aria-hidden="true"
													className="h-3 w-3 animate-spin"
												/>
												Mengunggah {progress}%
											</>
										) : (
											<>Selesai diunggah</>
										)}
									</p>
								</div>
							) : null}
						</div>
						<IconButton
							label="Hapus file"
							variant="ghost"
							size="sm"
							onClick={handleRemove}
							disabled={disabled}
						>
							<X aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
						</IconButton>
					</div>
				</div>
			) : null}

			<label
				htmlFor={inputId}
				onDragOver={(event) => {
					event.preventDefault();
					if (!disabled) setIsDragging(true);
				}}
				onDragLeave={() => setIsDragging(false)}
				onDrop={handleDrop}
				className={cn(
					'flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-control border border-dashed px-4 py-5 text-center transition-colors duration-150',
					isDragging
						? 'border-primary bg-primary-soft'
						: 'border-border-strong bg-surface hover:bg-surface-muted',
					disabled && 'pointer-events-none opacity-60'
				)}
			>
				<ImagePlus aria-hidden="true" className="h-5 w-5 text-text-muted" strokeWidth={1.5} />
				<span className="text-sm font-medium text-text">{selected ? 'Ganti file' : label}</span>
				<span className="text-xs text-text-muted">
					{hint ?? `JPG/PNG/WebP, maksimal ${formatFileSize(maxBytes)}`}
				</span>
			</label>
			<input
				ref={inputRef}
				id={inputId}
				type="file"
				accept={accept.join(',')}
				onChange={handleChange}
				disabled={disabled}
				className="sr-only"
			/>
			{error ? (
				<p className="text-xs font-medium text-danger" role="alert">
					{error}
				</p>
			) : null}
		</div>
	);
}
