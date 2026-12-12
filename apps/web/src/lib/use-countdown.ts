import { useEffect, useState } from 'react';

function remainingMs(target: string | null): number {
	if (!target) return 0;
	const time = Date.parse(target);
	if (Number.isNaN(time)) return 0;
	return Math.max(0, time - Date.now());
}

function formatRemaining(ms: number): string {
	const totalSeconds = Math.floor(ms / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	const pad = (value: number) => String(value).padStart(2, '0');
	return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Hitung mundur ke `expires_at` (ISO UTC). Server tetap sumber kebenaran:
 * ketika habis, halaman memuat ulang status dari server.
 */
export function useCountdown(target: string | null): { label: string; isExpired: boolean } {
	const [remaining, setRemaining] = useState(() => remainingMs(target));

	useEffect(() => {
		const initial = remainingMs(target);
		setRemaining(initial);
		// Jangan pasang interval bila target kosong atau sudah habis.
		if (!target || initial <= 0) return;
		const interval = window.setInterval(() => {
			const next = remainingMs(target);
			setRemaining(next);
			// Hentikan interval saat habis agar tidak re-render tiap detik selamanya.
			if (next <= 0) window.clearInterval(interval);
		}, 1000);
		return () => window.clearInterval(interval);
	}, [target]);

	return { label: formatRemaining(remaining), isExpired: remaining <= 0 };
}
