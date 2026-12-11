import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { cn } from '../../lib/cn';

export type TabItem = { id: string; label: string; count?: number };

/**
 * Filter/chip tabs dengan pola keyboard WAI-ARIA (Arrow, Home, End) dan roving tabindex.
 * Baris bisa di-scroll horizontal di HP tanpa memotong chip aktif.
 */
export function Tabs({
	items,
	value,
	onChange,
	ariaLabel,
	className
}: {
	items: readonly TabItem[];
	value: string;
	onChange: (id: string) => void;
	ariaLabel: string;
	className?: string;
}) {
	const refs = useRef(new Map<string, HTMLButtonElement | null>());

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
			role="tablist"
			aria-label={ariaLabel}
			onKeyDown={handleKeyDown}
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
						role="tab"
						id={`tab-${item.id}`}
						aria-selected={selected}
						tabIndex={selected ? 0 : -1}
						aria-controls={`panel-${item.id}`}
						onClick={() => onChange(item.id)}
						className={cn(
							'inline-flex h-9 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors duration-150',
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
