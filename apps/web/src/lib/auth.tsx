/**
 * Sesi admin: cek sesi saat mount, tangani 401 umum dan SESSION_REPLACED,
 * dan sediakan ProtectedRoute agar halaman admin tidak pernah tampil kosong.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router-dom';
import type { AdminSessionDto } from '@koperasi/shared';
import { api } from './api';
import { queryKeys } from './query';
import { PageLoading } from '../components/ui/PageLoading';

export type LoginPayload = { username: string; password: string };

type AuthContextValue = {
	session: AdminSessionDto | null;
	isLoading: boolean;
	isLoggingIn: boolean;
	notice: string | null;
	clearNotice: () => void;
	login: (payload: LoginPayload) => Promise<AdminSessionDto>;
	logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const SESSION_REPLACED_MESSAGE = 'Sesi admin digantikan oleh login di perangkat lain. Silakan masuk lagi.';
const SESSION_EXPIRED_MESSAGE = 'Sesi admin berakhir. Silakan masuk lagi.';

export function AuthProvider({ children }: { children: ReactNode }) {
	const queryClient = useQueryClient();
	const location = useLocation();
	const [notice, setNotice] = useState<string | null>(null);
	const [isLoggingIn, setIsLoggingIn] = useState(false);
	// Hanya periksa sesi di area admin; halaman publik tidak perlu memicu 401.
	const isAdminArea = location.pathname.startsWith('/admin');

	const sessionQuery = useQuery({
		queryKey: queryKeys.adminSession,
		queryFn: api.session,
		retry: false,
		staleTime: 60_000,
		enabled: isAdminArea
	});

	useEffect(() => {
		const onAuthProblem = (event: Event) => {
			const detail = (event as CustomEvent<{ code?: string }>).detail;
			setNotice(
				detail?.code === 'SESSION_REPLACED' ? SESSION_REPLACED_MESSAGE : SESSION_EXPIRED_MESSAGE
			);
			queryClient.setQueryData(queryKeys.adminSession, null);
		};
		window.addEventListener('koperasi:auth-problem', onAuthProblem);
		return () => window.removeEventListener('koperasi:auth-problem', onAuthProblem);
	}, [queryClient]);

	useEffect(() => {
		const error = sessionQuery.error;
		if (!error) return;
		const code = error instanceof Error && 'code' in error ? String(error.code) : '';
		if (code === 'SESSION_REPLACED') setNotice(SESSION_REPLACED_MESSAGE);
	}, [sessionQuery.error]);

	const login = useCallback(
		async (payload: LoginPayload) => {
			setIsLoggingIn(true);
			try {
				const session = await api.login(payload);
				setNotice(null);
				queryClient.setQueryData(queryKeys.adminSession, session);
				return session;
			} finally {
				setIsLoggingIn(false);
			}
		},
		[queryClient]
	);

	const logout = useCallback(async () => {
		try {
			await api.logout();
		} catch {
			/* sesi mungkin sudah berakhir — tetap bersihkan state lokal */
		} finally {
			queryClient.setQueryData(queryKeys.adminSession, null);
			queryClient.removeQueries({ queryKey: ['admin'] });
		}
	}, [queryClient]);

	const clearNotice = useCallback(() => setNotice(null), []);

	const value = useMemo<AuthContextValue>(
		() => ({
			session: sessionQuery.data ?? null,
			isLoading: sessionQuery.isLoading,
			isLoggingIn,
			notice,
			clearNotice,
			login,
			logout
		}),
		[sessionQuery.data, sessionQuery.isLoading, isLoggingIn, notice, clearNotice, login, logout]
	);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
	const context = useContext(AuthContext);
	if (!context) throw new Error('useAuth harus dipakai di dalam AuthProvider');
	return context;
}

/** Bungkus rute admin; tanpa sesi langsung ke halaman login (bukan 404/layar kosong). */
export function ProtectedRoute({ children }: { children: ReactNode }) {
	const { session, isLoading } = useAuth();
	const location = useLocation();

	if (isLoading) return <PageLoading label="Memeriksa sesi admin…" />;
	if (!session) {
		return (
			<Navigate to="/admin/login" replace state={{ from: `${location.pathname}${location.search}` }} />
		);
	}
	return <>{children}</>;
}
