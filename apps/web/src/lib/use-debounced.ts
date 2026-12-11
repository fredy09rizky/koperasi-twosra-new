import { useEffect, useState } from 'react';

/** Debounce nilai input agar query tidak berjalan di setiap ketukan (default 250ms). */
export function useDebounced<T>(value: T, delay = 250): T {
	const [debounced, setDebounced] = useState(value);

	useEffect(() => {
		const timer = window.setTimeout(() => setDebounced(value), delay);
		return () => window.clearTimeout(timer);
	}, [value, delay]);

	return debounced;
}
