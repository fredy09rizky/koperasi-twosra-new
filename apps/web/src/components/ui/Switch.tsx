import { useId } from 'react';
import { cn } from '../../lib/cn';

/** Toggle untuk pengaturan yang berlaku setelah disimpan (bukan switch langsung). */
export function Switch({
	checked,
	onChange,
	label,
	description,
	disabled = false,
	className
}: {
	checked: boolean;
	onChange: (checked: boolean) => void;
	label: string;
	description?: string;
	disabled?: boolean;
	className?: string;
}) {
	const id = useId();
	return (
		<div className={cn('flex items-start justify-between gap-4', className)}>
			<div className="min-w-0">
				<label htmlFor={id} className="text-sm font-medium text-text">
					{label}
				</label>
				{description ? <p className="mt-0.5 text-xs text-text-muted">{description}</p> : null}
			</div>
			<label className="relative inline-flex shrink-0 cursor-pointer items-center">
				<input
					id={id}
					type="checkbox"
					role="switch"
					className="peer sr-only"
					checked={checked}
					disabled={disabled}
					onChange={(event) => onChange(event.target.checked)}
				/>
				<span
					aria-hidden="true"
					className={cn(
						'h-6 w-11 rounded-full border transition-colors duration-150',
						'peer-focus-visible:ring-2 peer-focus-visible:ring-primary/35',
						checked ? 'border-primary bg-primary' : 'border-border-strong bg-surface-muted',
						disabled && 'opacity-50'
					)}
				/>
				<span
					aria-hidden="true"
					className={cn(
						'absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150',
						checked && 'translate-x-5'
					)}
				/>
			</label>
		</div>
	);
}
