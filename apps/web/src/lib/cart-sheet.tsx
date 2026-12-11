/**
 * Kontrol buka/tutup sheet keranjang dari mana pun (header, bar bawah katalog,
 * ringkasan checkout) tanpa mengangkat state ke setiap halaman.
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

type CartSheetContextValue = {
	isOpen: boolean;
	open: () => void;
	close: () => void;
};

const CartSheetContext = createContext<CartSheetContextValue | null>(null);

export function CartSheetProvider({ children }: { children: ReactNode }) {
	const [isOpen, setIsOpen] = useState(false);
	const open = useCallback(() => setIsOpen(true), []);
	const close = useCallback(() => setIsOpen(false), []);
	const value = useMemo<CartSheetContextValue>(() => ({ isOpen, open, close }), [isOpen, open, close]);

	return <CartSheetContext.Provider value={value}>{children}</CartSheetContext.Provider>;
}

export function useCartSheet(): CartSheetContextValue {
	const context = useContext(CartSheetContext);
	if (!context) throw new Error('useCartSheet harus dipakai di dalam CartSheetProvider');
	return context;
}
