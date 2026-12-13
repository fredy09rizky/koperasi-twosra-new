import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';

type ModalProps = {
	open: boolean;
	onClose: () => void;
	title: string;
	description?: string;
	children: ReactNode;
	footer?: ReactNode;
	size?: 'sm' | 'md' | 'lg';
	className?: string;
};

/**
 * `body.has-modal` dipakai CSS untuk mengunci scroll. Beberapa overlay bisa
 * terbuka bersamaan (mis. drawer + dialog konfirmasi), jadi pemakaiannya
 * dihitung referensi — bukan dihapus oleh overlay pertama yang ditutup.
 */
let openOverlayCount = 0;

export function lockBodyScroll(): void {
	openOverlayCount += 1;
	document.body.classList.add('has-modal');
}

export function unlockBodyScroll(): void {
	openOverlayCount = Math.max(0, openOverlayCount - 1);
	if (openOverlayCount === 0) document.body.classList.remove('has-modal');
}

/**
 * Dialog memakai elemen native `<dialog>`: focus trap, Esc, top layer, dan
 * pengembalian fokus otomatis dari browser. Tidak ada alert/confirm native.
 */
export function Modal({
	open,
	onClose,
	title,
	description,
	children,
	footer,
	size = 'md',
	className
}: ModalProps) {
	const dialogRef = useRef<HTMLDialogElement>(null);
	const titleId = useId();
	const descriptionId = useId();
	// Pemilik kunci scroll satu-satunya adalah efek `open` di bawah.
	const lockedRef = useRef(false);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		if (open) {
			if (!dialog.open) dialog.showModal();
			if (!lockedRef.current) {
				lockBodyScroll();
				lockedRef.current = true;
			}
		} else if (dialog.open) {
			dialog.close();
		}
		return () => {
			if (lockedRef.current) {
				unlockBodyScroll();
				lockedRef.current = false;
			}
		};
	}, [open]);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		const handleCancel = (event: Event) => {
			event.preventDefault();
			onClose();
		};
		const handleClose = () => {
			onClose();
		};
		dialog.addEventListener('cancel', handleCancel);
		dialog.addEventListener('close', handleClose);
		return () => {
			dialog.removeEventListener('cancel', handleCancel);
			dialog.removeEventListener('close', handleClose);
		};
	}, [onClose]);

	return (
		<dialog
			ref={dialogRef}
			className={cn('app-modal text-text', className)}
			data-size={size}
			aria-labelledby={titleId}
			aria-describedby={description ? descriptionId : undefined}
		>
			<div className="flex max-h-[calc(100dvh-32px)] flex-col sm:max-h-[calc(100dvh-64px)]">
				<header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
					<div className="min-w-0">
						<h2
							id={titleId}
							className="font-display text-lg font-semibold leading-tight text-text"
						>
							{title}
						</h2>
						{description ? (
							<p id={descriptionId} className="mt-0.5 text-sm text-text-muted">
								{description}
							</p>
						) : null}
					</div>
					<button
						type="button"
						onClick={onClose}
						aria-label="Tutup dialog"
						className="-mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-text-muted transition-colors hover:bg-surface-muted hover:text-text"
					>
						<X aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
					</button>
				</header>
				<div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
				{footer ? (
					<footer className="flex flex-col-reverse gap-2 border-t border-border px-4 py-3 sm:flex-row sm:justify-end sm:px-5">
						{footer}
					</footer>
				) : null}
			</div>
		</dialog>
	);
}
