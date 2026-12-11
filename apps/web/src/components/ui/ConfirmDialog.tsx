import type { ReactNode } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';

/** Dialog konfirmasi untuk aksi destruktif/final; selalu menyebut objeknya. */
export function ConfirmDialog({
	open,
	title,
	message,
	confirmLabel = 'Ya, lanjutkan',
	cancelLabel = 'Batal',
	tone = 'danger',
	loading = false,
	onConfirm,
	onCancel,
	children
}: {
	open: boolean;
	title: string;
	message: ReactNode;
	confirmLabel?: string;
	cancelLabel?: string;
	tone?: 'danger' | 'primary';
	loading?: boolean;
	onConfirm: () => void;
	onCancel: () => void;
	children?: ReactNode;
}) {
	return (
		<Modal
			open={open}
			onClose={onCancel}
			title={title}
			size="sm"
			footer={
				<>
					<Button variant="secondary" onClick={onCancel} disabled={loading}>
						{cancelLabel}
					</Button>
					<Button
						variant={tone === 'danger' ? 'danger' : 'primary'}
						onClick={onConfirm}
						loading={loading}
						loadingLabel="Memproses"
					>
						{confirmLabel}
					</Button>
				</>
			}
		>
			<div className="text-sm leading-relaxed text-text-muted">{message}</div>
			{children ? <div className="mt-3">{children}</div> : null}
		</Modal>
	);
}
