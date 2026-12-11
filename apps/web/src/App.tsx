import { useEffect } from 'react';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/query';
import { ToastProvider } from './lib/toast';
import { CartProvider } from './lib/cart';
import { AuthProvider } from './lib/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppRoutes } from './routes';

/** Kembalikan posisi scroll ke atas setiap pindah halaman. */
function ScrollToTop() {
	const { pathname } = useLocation();
	useEffect(() => {
		window.scrollTo(0, 0);
	}, [pathname]);
	return null;
}

export function App() {
	return (
		<ErrorBoundary>
			<QueryClientProvider client={queryClient}>
				<BrowserRouter>
					<ScrollToTop />
					<ToastProvider>
						<CartProvider>
							<AuthProvider>
								<AppRoutes />
							</AuthProvider>
						</CartProvider>
					</ToastProvider>
				</BrowserRouter>
			</QueryClientProvider>
		</ErrorBoundary>
	);
}
