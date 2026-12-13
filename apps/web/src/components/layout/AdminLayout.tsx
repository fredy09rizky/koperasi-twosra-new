import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
	ChartColumn,
	ClipboardList,
	LayoutDashboard,
	LogOut,
	Menu,
	Moon,
	Package,
	Settings,
	Sun,
	X
} from 'lucide-react';
import { formatWibDateTime } from '@koperasi/shared';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { queryKeys } from '../../lib/query';
import { isDarkMode, useTheme } from '../../lib/theme';
import { useToast } from '../../lib/toast';
import { cn } from '../../lib/cn';
import { IconButton } from '../ui/IconButton';
import { lockBodyScroll, unlockBodyScroll } from '../ui/Modal';

type NavItem = { to: string; label: string; icon: typeof LayoutDashboard; end?: boolean; badge?: number };

function useAdminNav(): { groups: { label: string; items: NavItem[] }[] } {
	const { data: pending } = useQuery({
		queryKey: queryKeys.adminOrders({ status: 'MENUNGGU_VERIFIKASI', limit: 1, page: 1 }),
		queryFn: () => api.adminOrders({ status: 'MENUNGGU_VERIFIKASI', limit: 1, page: 1 }),
		staleTime: 30_000
	});

	return {
		groups: [
			{
				label: 'Utama',
				items: [{ to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true }]
			},
			{
				label: 'Transaksi',
				items: [
					{
						to: '/admin/pesanan',
						label: 'Pesanan',
						icon: ClipboardList,
						badge: pending?.total ?? 0
					}
				]
			},
			{
				label: 'Katalog',
				items: [{ to: '/admin/produk', label: 'Produk', icon: Package }]
			},
			{
				label: 'Laporan',
				items: [{ to: '/admin/statistik', label: 'Statistik', icon: ChartColumn }]
			},
			{
				label: 'Sistem',
				items: [{ to: '/admin/pengaturan', label: 'Pengaturan', icon: Settings }]
			}
		]
	};
}

/** Kerangka admin: sidebar 240px di desktop, drawer + topbar di mobile/tablet. */
export function AdminLayout() {
	const { session, logout } = useAuth();
	const navigate = useNavigate();
	const location = useLocation();
	const toast = useToast();
	const { mode, toggle } = useTheme();
	const [drawerOpen, setDrawerOpen] = useState(false);
	const closeButtonRef = useRef<HTMLButtonElement>(null);
	const { groups } = useAdminNav();

	useEffect(() => {
		setDrawerOpen(false);
	}, [location.pathname]);

	// Halaman admin tidak boleh diindeks mesin pencari.
	useEffect(() => {
		const previousTitle = document.title;
		document.title = 'Admin · Koperasi TWOSRA';
		let robots = document.querySelector('meta[name="robots"]');
		const previousRobots = robots?.getAttribute('content') ?? null;
		if (!robots) {
			robots = document.createElement('meta');
			robots.setAttribute('name', 'robots');
			document.head.appendChild(robots);
		}
		robots.setAttribute('content', 'noindex, nofollow');
		return () => {
			document.title = previousTitle;
			if (previousRobots !== null) robots?.setAttribute('content', previousRobots);
			else robots?.remove();
		};
	}, []);

	useEffect(() => {
		if (!drawerOpen) return;
		lockBodyScroll();
		closeButtonRef.current?.focus();
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') setDrawerOpen(false);
		};
		window.addEventListener('keydown', onKeyDown);
		return () => {
			window.removeEventListener('keydown', onKeyDown);
			unlockBodyScroll();
		};
	}, [drawerOpen]);

	const handleLogout = async () => {
		await logout();
		toast.success('Berhasil keluar');
		navigate('/admin/login', { replace: true });
	};

	return (
		<div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
			{/* Sidebar desktop */}
			<aside className="hidden border-r border-border bg-surface lg:flex lg:flex-col">
				<BrandBlock />
				<nav aria-label="Navigasi admin" className="flex-1 overflow-y-auto px-2 py-2">
					<AdminNavList groups={groups} />
				</nav>
				<div className="border-t border-border p-3">
					<p className="truncate text-sm font-medium text-text">{session?.username ?? 'Admin'}</p>
					<p className="mt-0.5 text-xs text-text-muted">
						Masuk {session?.last_login_at ? formatWibDateTime(session.last_login_at) : '—'}
					</p>
					<button
						type="button"
						onClick={handleLogout}
						className="mt-2 inline-flex h-9 w-full items-center gap-2 rounded-control px-2 text-sm font-medium text-text-muted transition-colors hover:bg-surface-muted hover:text-text"
					>
						<LogOut aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
						Keluar
					</button>
				</div>
			</aside>

			{/* Drawer mobile */}
			{drawerOpen ? (
				<div className="fixed inset-0 z-[var(--z-overlay)] lg:hidden">
					<button
						type="button"
						aria-label="Tutup menu"
						onClick={() => setDrawerOpen(false)}
						className="absolute inset-0 bg-ink/45"
					/>
					<div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-border bg-surface">
						<div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
							<BrandBlock compact />
							<button
								ref={closeButtonRef}
								type="button"
								onClick={() => setDrawerOpen(false)}
								aria-label="Tutup menu"
								className="grid h-9 w-9 place-items-center rounded-full text-text-muted hover:bg-surface-muted hover:text-text"
							>
								<X aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
							</button>
						</div>
						<nav aria-label="Navigasi admin" className="flex-1 overflow-y-auto px-2 py-2">
							<AdminNavList groups={groups} />
						</nav>
						<div className="border-t border-border p-3">
							<p className="truncate text-sm font-medium text-text">
								{session?.username ?? 'Admin'}
							</p>
							<button
								type="button"
								onClick={handleLogout}
								className="mt-2 inline-flex h-9 w-full items-center gap-2 rounded-control px-2 text-sm font-medium text-text-muted transition-colors hover:bg-surface-muted hover:text-text"
							>
								<LogOut aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
								Keluar
							</button>
						</div>
					</div>
				</div>
			) : null}

			<div className="flex min-w-0 flex-col">
				<header className="sticky top-0 z-[var(--z-sticky)] flex h-14 items-center justify-between gap-2 border-b border-border bg-bg/95 px-4 backdrop-blur sm:px-6">
					<div className="flex min-w-0 items-center gap-2">
						<button
							type="button"
							onClick={() => setDrawerOpen(true)}
							aria-label="Buka menu navigasi"
							className="grid h-9 w-9 place-items-center rounded-control text-text-muted hover:bg-surface-muted hover:text-text lg:hidden"
						>
							<Menu aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
						</button>
						<span className="mono-label hidden sm:block">Dasbor Koperasi</span>
					</div>
					<div className="flex items-center gap-1.5">
						<IconButton
							label={isDarkMode(mode) ? 'Aktifkan tema terang' : 'Aktifkan tema gelap'}
							variant="ghost"
							size="sm"
							onClick={toggle}
						>
							{isDarkMode(mode) ? (
								<Sun aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
							) : (
								<Moon aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
							)}
						</IconButton>
						<span className="hidden max-w-[16rem] truncate text-sm text-text-muted sm:inline">
							{session?.username}
						</span>
						<IconButton label="Keluar" variant="outline" size="sm" onClick={handleLogout}>
							<LogOut aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
						</IconButton>
					</div>
				</header>
				<main id="konten" className="min-w-0 flex-1 px-4 py-4 sm:px-6 sm:py-6">
					<div className="mx-auto w-full max-w-[1400px]">
						<Outlet />
					</div>
				</main>
			</div>
		</div>
	);
}

function BrandBlock({ compact = false }: { compact?: boolean }) {
	return (
		<div className={cn('flex items-center gap-2', compact ? 'py-0' : 'border-b border-border px-4 py-3')}>
			<img
				src="/images/logo-img.png"
				alt=""
				width={28}
				height={28}
				className="h-7 w-7 object-contain"
			/>
			<div className="min-w-0">
				<p className="truncate font-display text-sm font-bold text-text">Koperasi TWOSRA</p>
				{!compact ? <p className="mono-label">Admin</p> : null}
			</div>
		</div>
	);
}

function AdminNavList({ groups }: { groups: { label: string; items: NavItem[] }[] }) {
	return (
		<>
			{groups.map((group) => (
				<div key={group.label} className="mb-3">
					<p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-text-subtle">
						{group.label}
					</p>
					<ul className="space-y-0.5">
						{group.items.map((item) => {
							const Icon = item.icon;
							return (
								<li key={item.to}>
									<NavLink
										to={item.to}
										end={item.end}
										className={({ isActive }) =>
											cn(
												'flex h-10 items-center gap-2.5 rounded-control px-2 text-sm font-medium transition-colors',
												isActive
													? 'bg-primary-soft text-primary-text'
													: 'text-text-muted hover:bg-surface-muted hover:text-text'
											)
										}
									>
										<Icon
											aria-hidden="true"
											className="h-5 w-5 shrink-0"
											strokeWidth={1.75}
										/>
										<span className="flex-1 truncate">{item.label}</span>
										{item.badge && item.badge > 0 ? (
											<span className="tabular grid h-5 min-w-5 place-items-center rounded-full bg-warning-soft px-1 text-[11px] font-bold text-warning">
												{item.badge > 99 ? '99+' : item.badge}
											</span>
										) : null}
									</NavLink>
								</li>
							);
						})}
					</ul>
				</div>
			))}
		</>
	);
}
