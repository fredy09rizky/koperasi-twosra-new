/**
 * Tema terang/gelap/sistem. Token warna ada di styles/tokens.css sehingga mengganti
 * atribut `data-theme` pada <html> sudah mengubah seluruh aplikasi.
 */
import { useCallback, useEffect, useState } from 'react';
import { readString, storageKeys, writeString } from './storage';

export type ThemeMode = 'light' | 'dark' | 'system';

function readThemeMode(): ThemeMode {
	const stored = readString(storageKeys.theme);
	if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
	return 'system';
}

function prefersDark(): boolean {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
	return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function isDarkMode(mode: ThemeMode): boolean {
	if (mode === 'system') return prefersDark();
	return mode === 'dark';
}

/** Terapkan tema ke <html>; mode `system` mengikuti preferensi OS. */
export function applyTheme(mode: ThemeMode): void {
	const root = document.documentElement;
	if (mode === 'system') {
		root.removeAttribute('data-theme');
	} else {
		root.setAttribute('data-theme', mode);
	}
	writeString(storageKeys.theme, mode);
}

/** Dipanggil sekali sebelum render agar tidak ada kedip tema. */
export function initTheme(): void {
	applyTheme(readThemeMode());
}

export function useTheme() {
	const [mode, setModeState] = useState<ThemeMode>(() => readThemeMode());

	useEffect(() => {
		applyTheme(mode);
	}, [mode]);

	useEffect(() => {
		if (typeof window.matchMedia !== 'function') return;
		const media = window.matchMedia('(prefers-color-scheme: dark)');
		const onChange = () => {
			if (readThemeMode() === 'system') applyTheme('system');
		};
		media.addEventListener('change', onChange);
		return () => media.removeEventListener('change', onChange);
	}, []);

	const setMode = useCallback((next: ThemeMode) => setModeState(next), []);
	const toggle = useCallback(() => {
		setModeState((current) => (isDarkMode(current) ? 'light' : 'dark'));
	}, []);

	return { mode, setMode, toggle };
}
