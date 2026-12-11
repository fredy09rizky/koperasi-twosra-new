import { cloneElement, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from '../../lib/cn';

type FieldControlProps = {
	id?: string;
	invalid?: boolean;
	required?: boolean;
	'aria-invalid'?: boolean;
	'aria-describedby'?: string;
};

type FieldProps = {
	/** Harus sama dengan id kontrol di dalamnya. */
	htmlFor: string;
	label: string;
	hint?: string;
	error?: string;
	required?: boolean;
	className?: string;
	children: ReactNode;
};

/**
 * Struktur field standar: label di atas, kontrol, hint/error di bawah.
 * Error dan hint dihubungkan lewat `aria-describedby`; tidak ada bubble validasi browser.
 */
export function Field({ htmlFor, label, hint, error, required, className, children }: FieldProps) {
	const errorId = `${htmlFor}-error`;
	const hintId = `${htmlFor}-hint`;
	const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ');

	const control = isValidElement(children)
		? cloneElement(children as ReactElement<FieldControlProps>, {
				id: htmlFor,
				invalid: Boolean(error),
				'aria-invalid': error ? true : undefined,
				'aria-describedby': describedBy || undefined,
				required: required || undefined
			})
		: children;

	return (
		<div className={cn('grid gap-1.5', className)}>
			<label htmlFor={htmlFor} className="text-sm font-medium text-text">
				{label}
				{required ? (
					<span className="ml-0.5 text-danger" aria-hidden="true">
						*
					</span>
				) : null}
			</label>
			{control}
			{error ? (
				<p id={errorId} className="text-xs font-medium text-danger">
					{error}
				</p>
			) : hint ? (
				<p id={hintId} className="text-xs text-text-muted">
					{hint}
				</p>
			) : null}
		</div>
	);
}
