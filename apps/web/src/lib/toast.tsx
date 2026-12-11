/**
 * Sistem toast tunggal: satu live region, tanpa alert/confirm native.
 * Maksimal 3 toast bertumpuk, hilang otomatis 4,5 detik.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { cn } from './cn';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

type ToastItem = { id: number; tone: ToastTone; message: string };

export type ToastApi = {
	success: (message: string) => void;
	error: (message: string) => void;
	warning: (message: string) => void;
	info: (message: string) => void;
	dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

const toneStyles: Record<ToastTone, string> = {
	success: 'border-success/30 bg-success-soft text-success',
	error: 'border-danger/30 bg-danger-soft text-danger',
	warning: 'border-warning/30 bg-warning-soft text-warning',
	info: 'border-info/30 bg-info-soft text-info'
};

const toneIcons = {
	success: CircleCheck,
	error: CircleAlert,
	warning: TriangleAlert,
	info: Info
} satisfies Record<ToastTone, typeof CircleCheck>;

export function ToastProvider({ children }: { children: ReactNode }) {
	const [items, setItems] = useState<ToastItem[]>([]);
	const counter = useRef(0);
	const timers = useRef(new Map<number, number>());

	const dismiss = useCallback((id: number) => {
		setItems((prev) => prev.filter((item) => item.id !== id));
		const timer = timers.current.get(id);
		if (timer !== undefined) {
			window.clearTimeout(timer);
			timers.current.delete(id);
		}
	}, []);

	const push = useCallback(
		(tone: ToastTone, message: string) => {
			const id = ++counter.current;
			setItems((prev) => [...prev.slice(-2), { id, tone, message }]);
			const timer = window.setTimeout(() => dismiss(id), 4500);
			timers.current.set(id, timer);
		},
		[dismiss]
	);

	useEffect(() => {
		const activeTimers = timers.current;
		return () => {
			for (const timer of activeTimers.values()) window.clearTimeout(timer);
			activeTimers.clear();
		};
	}, []);

	const api = useMemo<ToastApi>(
		() => ({
			success: (message) => push('success', message),
			error: (message) => push('error', message),
			warning: (message) => push('warning', message),
			info: (message) => push('info', message),
			dismiss
		}),
		[push, dismiss]
	);

	return (
		<ToastContext.Provider value={api}>
			{children}
			<div
				className="pointer-events-none fixed inset-x-0 top-3 z-[var(--z-toast)] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-4 sm:items-end"
				aria-live="polite"
				aria-atomic="false"
			>
				{items.map((item) => {
					const Icon = toneIcons[item.tone];
					const isError = item.tone === 'error';
					return (
						<div
							key={item.id}
							role={isError ? 'alert' : 'status'}
							className={cn(
								'pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-control border px-3 py-2 text-sm shadow-overlay animate-fade-in',
								toneStyles[item.tone]
							)}
						>
							<Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
							<p className="min-w-0 flex-1 leading-snug">{item.message}</p>
							<button
								type="button"
								onClick={() => dismiss(item.id)}
								aria-label="Tutup notifikasi"
								className="-mr-1 rounded p-1 opacity-70 transition-colors hover:opacity-100 focus-visible:opacity-100"
							>
								<X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
							</button>
						</div>
					);
				})}
			</div>
		</ToastContext.Provider>
	);
}

export function useToast(): ToastApi {
	const context = useContext(ToastContext);
	if (!context) throw new Error('useToast harus dipakai di dalam ToastProvider');
	return context;
}
