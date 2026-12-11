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

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		if (open) {
			if (!dialog.open) dialog.showModal();
			document.body.classList.add('has-modal');
		} else if (dialog.open) {
			dialog.close();
			document.body.classList.remove('has-modal');
		}
	}, [open]);

	useEffect(() => {
		const dialog = dialogRef.current;
		if (!dialog) return;
		const handleCancel = (event: Event) => {
			event.preventDefault();
			onClose();
		};
		const handleClose = () => {
			document.body.classList.remove('has-modal');
			onClose();
		};
		dialog.addEventListener('cancel', handleCancel);
		dialog.addEventListener('close', handleClose);
		return () => {
			dialog.removeEventListener('cancel', handleCancel);
			dialog.removeEventListener('close', handleClose);
			document.body.classList.remove('has-modal');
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
