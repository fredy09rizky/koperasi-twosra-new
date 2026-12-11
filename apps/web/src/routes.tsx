import { Suspense, lazy } from 'react';
import type { ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import { StudentLayout } from './components/layout/StudentLayout';
import { PageLoading } from './components/ui/PageLoading';
import { ProtectedRoute } from './lib/auth';
import { CatalogPage } from './pages/student/CatalogPage';
import { CheckoutPage } from './pages/student/CheckoutPage';
import { OrderStatusPage } from './pages/student/OrderStatusPage';
import { TrackOrderPage } from './pages/student/TrackOrderPage';
import { VerifyPage } from './pages/student/VerifyPage';
import { NotFoundPage } from './pages/NotFoundPage';

// Rute admin dimuat terpisah (lazy) agar bundle siswa tetap ringan.
const AdminLayout = lazy(() =>
	import('./components/layout/AdminLayout').then((m) => ({ default: m.AdminLayout }))
);
const LoginPage = lazy(() => import('./pages/admin/LoginPage').then((m) => ({ default: m.LoginPage })));
const DashboardPage = lazy(() =>
	import('./pages/admin/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const OrdersPage = lazy(() => import('./pages/admin/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const OrderDetailPage = lazy(() =>
	import('./pages/admin/OrderDetailPage').then((m) => ({ default: m.OrderDetailPage }))
);
const ProductsPage = lazy(() =>
	import('./pages/admin/ProductsPage').then((m) => ({ default: m.ProductsPage }))
);
const StatsPage = lazy(() => import('./pages/admin/StatsPage').then((m) => ({ default: m.StatsPage })));
const SettingsPage = lazy(() =>
	import('./pages/admin/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function LazyPage({ children }: { children: ReactNode }) {
	return <Suspense fallback={<PageLoading label="Memuat halaman admin…" />}>{children}</Suspense>;
}

export function AppRoutes() {
	return (
		<Routes>
			<Route element={<StudentLayout />}>
				<Route index element={<CatalogPage />} />
				<Route path="checkout" element={<CheckoutPage />} />
				<Route path="lacak" element={<TrackOrderPage />} />
				<Route path="pesanan/:token" element={<OrderStatusPage />} />
				<Route path="*" element={<NotFoundPage />} />
			</Route>

			<Route path="verifikasi/:token" element={<VerifyPage />} />

			<Route
				path="admin/login"
				element={
					<LazyPage>
						<LoginPage />
					</LazyPage>
				}
			/>

			<Route
				path="admin"
				element={
					<ProtectedRoute>
						<LazyPage>
							<AdminLayout />
						</LazyPage>
					</ProtectedRoute>
				}
			>
				<Route
					index
					element={
						<LazyPage>
							<DashboardPage />
						</LazyPage>
					}
				/>
				<Route
					path="pesanan"
					element={
						<LazyPage>
							<OrdersPage />
						</LazyPage>
					}
				/>
				<Route
					path="pesanan/:id"
					element={
						<LazyPage>
							<OrderDetailPage />
						</LazyPage>
					}
				/>
				<Route
					path="produk"
					element={
						<LazyPage>
							<ProductsPage />
						</LazyPage>
					}
				/>
				<Route
					path="statistik"
					element={
						<LazyPage>
							<StatsPage />
						</LazyPage>
					}
				/>
				<Route
					path="pengaturan"
					element={
						<LazyPage>
							<SettingsPage />
						</LazyPage>
					}
				/>
				<Route path="*" element={<NotFoundPage />} />
			</Route>
		</Routes>
	);
}
