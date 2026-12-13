/**
 * Keranjang belanja siswa.
 * - persistensi localStorage `koperasi_cart_v2`
 * - maksimal 5 jenis barang (LIMITS.MAX_DISTINCT_ITEMS) dan 20 unit per jenis
 *   (LIMITS.MAX_QUANTITY_PER_ITEM) serta tidak melebihi stok tersedia
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { LIMITS } from '@koperasi/shared';
import type { ProductDto } from '@koperasi/shared';
import { readJson, storageKeys, writeJson } from './storage';
import { useToast } from './toast';

export type CartLine = {
	code: string;
	name: string;
	price: number;
	category: string;
	image_url: string | null;
	quantity: number;
	stock: number;
};

export type CartContextValue = {
	lines: CartLine[];
	/** Total unit di keranjang (untuk badge header). */
	count: number;
	/** Jumlah jenis barang (maksimal 5). */
	distinctCount: number;
	subtotal: number;
	isFull: boolean;
	add: (product: ProductDto, quantity?: number) => void;
	increment: (code: string) => void;
	decrement: (code: string) => void;
	setQuantity: (code: string, quantity: number) => void;
	remove: (code: string) => void;
	clear: (silent?: boolean) => void;
	/** Sinkronkan keranjang dengan stok terbaru dari server. */
	revalidate: (products: ProductDto[]) => void;
};

const CartContext = createContext<CartContextValue | null>(null);

const MAX_QUANTITY = LIMITS.MAX_QUANTITY_PER_ITEM;
const MAX_DISTINCT = LIMITS.MAX_DISTINCT_ITEMS;

function isCartLine(value: unknown): value is CartLine {
	if (typeof value !== 'object' || value === null) return false;
	const line = value as Record<string, unknown>;
	return (
		typeof line['code'] === 'string' &&
		typeof line['name'] === 'string' &&
		typeof line['price'] === 'number' &&
		typeof line['quantity'] === 'number' &&
		typeof line['stock'] === 'number'
	);
}

function readCart(): CartLine[] {
	const raw = readJson<unknown>(storageKeys.cart, []);
	if (!Array.isArray(raw)) return [];
	return raw.filter(isCartLine).slice(0, MAX_DISTINCT);
}

function clampQuantity(quantity: number, stock: number): number {
	return Math.max(1, Math.min(Math.trunc(quantity), MAX_QUANTITY, Math.max(1, stock)));
}

export function CartProvider({ children }: { children: ReactNode }) {
	const toast = useToast();
	const [lines, setLines] = useState<CartLine[]>(() => readCart());
	const isFirstRender = useRef(true);

	useEffect(() => {
		if (isFirstRender.current) {
			isFirstRender.current = false;
			return;
		}
		writeJson(storageKeys.cart, lines);
	}, [lines]);

	const add = useCallback(
		(product: ProductDto, quantity = 1) => {
			if (product.available_stock <= 0) {
				toast.warning('Stok produk habis');
				return;
			}
			// Keputusan + toast dihitung di luar updater state: updater harus murni
			// (StrictMode memanggilnya dua kali dan setState provider lain di dalamnya
			// bisa memicu peringatan React / toast ganda).
			const existing = lines.find((line) => line.code === product.code);
			if (existing) {
				const maxStock = Math.min(product.available_stock, MAX_QUANTITY);
				const nextQuantity = Math.min(existing.quantity + quantity, maxStock);
				if (nextQuantity === existing.quantity) {
					toast.warning(`Maksimal ${maxStock} unit`);
					return;
				}
				setLines((prev) =>
					prev.map((line) =>
						line.code === product.code
							? {
									...line,
									quantity: nextQuantity,
									stock: product.available_stock,
									price: product.price
								}
							: line
					)
				);
				return;
			}
			if (lines.length >= MAX_DISTINCT) {
				toast.warning(`Maksimal ${MAX_DISTINCT} jenis barang`);
				return;
			}
			setLines((prev) => [
				...prev,
				{
					code: product.code,
					name: product.name,
					price: product.price,
					category: product.category,
					image_url: product.image_url,
					quantity: clampQuantity(quantity, product.available_stock),
					stock: product.available_stock
				}
			]);
			toast.success(`${product.name} masuk keranjang`);
		},
		[toast, lines]
	);

	const increment = useCallback(
		(code: string) => {
			const current = lines.find((line) => line.code === code);
			if (!current) return;
			const maxStock = Math.min(current.stock, MAX_QUANTITY);
			if (current.quantity >= maxStock) {
				toast.warning('Batas jumlah tercapai');
				return;
			}
			setLines((prev) =>
				prev.map((line) => (line.code === code ? { ...line, quantity: line.quantity + 1 } : line))
			);
		},
		[toast, lines]
	);

	const decrement = useCallback((code: string) => {
		setLines((prev) =>
			prev.map((line) =>
				line.code === code ? { ...line, quantity: Math.max(1, line.quantity - 1) } : line
			)
		);
	}, []);

	const setQuantity = useCallback((code: string, quantity: number) => {
		setLines((prev) =>
			prev.map((line) =>
				line.code === code ? { ...line, quantity: clampQuantity(quantity, line.stock) } : line
			)
		);
	}, []);

	const remove = useCallback(
		(code: string) => {
			setLines((prev) => prev.filter((line) => line.code !== code));
			toast.success('Produk dihapus dari keranjang');
		},
		[toast]
	);

	const clear = useCallback(
		(silent = false) => {
			setLines([]);
			if (!silent) toast.success('Keranjang dikosongkan');
		},
		[toast]
	);

	const revalidate = useCallback(
		(products: ProductDto[]) => {
			const byCode = new Map(products.map((product) => [product.code, product]));
			let changed = false;
			const next: CartLine[] = [];
			for (const line of lines) {
				const product = byCode.get(line.code);
				if (!product || product.available_stock <= 0) {
					changed = true;
					continue;
				}
				const nextQuantity = clampQuantity(line.quantity, product.available_stock);
				if (nextQuantity !== line.quantity || product.price !== line.price) changed = true;
				next.push({
					...line,
					name: product.name,
					price: product.price,
					category: product.category,
					image_url: product.image_url,
					quantity: nextQuantity,
					stock: product.available_stock
				});
			}
			if (!changed) return;
			setLines(next);
			toast.info('Keranjang disesuaikan dengan stok terbaru');
		},
		[toast, lines]
	);

	const value = useMemo<CartContextValue>(() => {
		const count = lines.reduce((total, line) => total + line.quantity, 0);
		const subtotal = lines.reduce((total, line) => total + line.price * line.quantity, 0);
		return {
			lines,
			count,
			distinctCount: lines.length,
			subtotal,
			isFull: lines.length >= MAX_DISTINCT,
			add,
			increment,
			decrement,
			setQuantity,
			remove,
			clear,
			revalidate
		};
	}, [lines, add, increment, decrement, setQuantity, remove, clear, revalidate]);

	return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
	const context = useContext(CartContext);
	if (!context) throw new Error('useCart harus dipakai di dalam CartProvider');
	return context;
}
