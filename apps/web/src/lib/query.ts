/**
 * Konfigurasi React Query: kunci stabil, staleTime sesuai konteks, dan aturan retry
 * yang tidak mengulang kesalahan 4xx.
 */
import { QueryClient } from '@tanstack/react-query';
import type { AdminOrderListParams } from './api';
import { ApiError } from './api';

function shouldRetry(failureCount: number, error: unknown): boolean {
	if (error instanceof ApiError) {
		if (!error.isRetryable) return false;
	}
	return failureCount < 1;
}

export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			staleTime: 30_000,
			gcTime: 5 * 60_000,
			refetchOnWindowFocus: false,
			retry: shouldRetry
		},
		mutations: {
			// Mutasi tidak idempoten (buat pesanan, unggah bukti). Retry otomatis bisa
			// menghasilkan pesanan/unggahan ganda saat respons server hilang di jaringan.
			retry: false
		}
	}
});

export const queryKeys = {
	products: ['products'] as const,
	store: ['store'] as const,
	order: (token: string) => ['order', token] as const,
	verify: (token: string) => ['verify', token] as const,
	adminSession: ['admin', 'session'] as const,
	adminOrders: (params: AdminOrderListParams) =>
		[
			'admin',
			'orders',
			params.status ?? 'ALL',
			params.search ?? '',
			params.from ?? '',
			params.to ?? '',
			params.page ?? 1,
			params.limit ?? 20
		] as const,
	adminOrdersAll: ['admin', 'orders'] as const,
	adminOrder: (id: string) => ['admin', 'order', id] as const,
	adminProducts: ['admin', 'products'] as const,
	adminSettings: ['admin', 'settings'] as const,
	adminStats: (from: string, to: string) => ['admin', 'stats', from, to] as const,
	adminImagePolicy: ['admin', 'image-policy'] as const
};
