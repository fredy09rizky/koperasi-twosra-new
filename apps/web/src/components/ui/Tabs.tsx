import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { cn } from '../../lib/cn';

export type TabItem = { id: string; label: string; count?: number };

/**
 * Chip baris yang bisa di-scroll horizontal di HP tanpa memotong chip aktif.
 * Dua varian: `tabs` (role tablist + Arrow/Home/End + roving tabindex, dipakai bersama
 * tabpanel) dan `filter` (role group + aria-pressed, untuk filter tanpa panel).
 */
export function Tabs({
	items,
	value,
	onChange,
	ariaLabel,
	className,
	variant = 'tabs'
}: {
	items: readonly TabItem[];
	value: string;
	onChange: (id: string) => void;
	ariaLabel: string;
	className?: string;
	variant?: 'tabs' | 'filter';
}) {
	const refs = useRef(new Map<string, HTMLButtonElement | null>());
	const isFilter = variant === 'filter';

	const focusTab = (id: string) => {
		const button = refs.current.get(id);
		button?.focus();
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const index = items.findIndex((item) => item.id === value);
		if (index < 0) return;
		let nextIndex: number;
		if (event.key === 'ArrowRight') nextIndex = (index + 1) % items.length;
		else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + items.length) % items.length;
		else if (event.key === 'Home') nextIndex = 0;
		else if (event.key === 'End') nextIndex = items.length - 1;
		else return;
		event.preventDefault();
		const next = items[nextIndex];
		if (!next) return;
		onChange(next.id);
		focusTab(next.id);
	};

	return (
		<div
			role={isFilter ? 'group' : 'tablist'}
			aria-label={ariaLabel}
			onKeyDown={isFilter ? undefined : handleKeyDown}
			className={cn(
				'no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0',
				className
			)}
		>
			{items.map((item) => {
				const selected = item.id === value;
				return (
					<button
						key={item.id}
						ref={(node) => {
							refs.current.set(item.id, node);
						}}
						type="button"
						role={isFilter ? undefined : 'tab'}
						id={isFilter ? undefined : `tab-${item.id}`}
						aria-selected={isFilter ? undefined : selected}
						aria-pressed={isFilter ? selected : undefined}
						tabIndex={isFilter ? undefined : selected ? 0 : -1}
						aria-controls={isFilter ? undefined : `panel-${item.id}`}
						onClick={() => onChange(item.id)}
						className={cn(
							'inline-flex h-11 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors duration-150 sm:h-9',
							selected
								? 'border-ink bg-ink text-on-ink'
								: 'border-border-strong bg-transparent text-text hover:bg-surface-muted'
						)}
					>
						{item.label}
						{typeof item.count === 'number' ? (
							<span
								className={cn(
									'tabular inline-grid h-5 min-w-5 place-items-center rounded-full px-1 text-xs',
									selected ? 'bg-white/20 text-on-ink' : 'bg-surface-muted text-text-muted'
								)}
							>
								{item.count}
							</span>
						) : null}
					</button>
				);
			})}
		</div>
	);
}
