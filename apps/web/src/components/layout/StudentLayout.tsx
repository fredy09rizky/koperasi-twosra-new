import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Moon, Search, ShoppingCart, Sun, Volume2, VolumeX } from 'lucide-react';
import { formatOperatingHours, formatWaNumber, isValidWaNumber, normalizeWaNumber } from '@koperasi/shared';
import { api } from '../../lib/api';
import { queryKeys } from '../../lib/query';
import { useCart } from '../../lib/cart';
import { CartSheetProvider, useCartSheet } from '../../lib/cart-sheet';
import { isSoundMuted, setSoundMuted } from '../../lib/sound';
import { isDarkMode, useTheme } from '../../lib/theme';
import { cn } from '../../lib/cn';
import { CartSheet } from '../student/CartSheet';
import { IconButton } from '../ui/IconButton';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
	cn(
		'inline-flex h-9 items-center rounded-control px-3 text-sm font-medium transition-colors',
		isActive
			? 'bg-primary-soft text-primary-text'
			: 'text-text-muted hover:bg-surface-muted hover:text-text'
	);

/** Kerangka halaman siswa: header + konten + footer + sheet keranjang. */
export function StudentLayout() {
	return (
		<CartSheetProvider>
			<div className="flex min-h-dvh flex-col">
				<a
					href="#konten"
					className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[1400] focus:rounded-control focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-on-primary"
				>
					Lompat ke konten
				</a>
				<StudentHeader />
				<main id="konten" className="min-w-0 flex-1 pb-24 sm:pb-0">
					<Outlet />
				</main>
				<StudentFooter />
			</div>
			<CartSheet />
		</CartSheetProvider>
	);
}

function StudentHeader() {
	const { count } = useCart();
	const { open } = useCartSheet();
	const { mode, toggle } = useTheme();
	const [muted, setMuted] = useState(() => isSoundMuted());

	const toggleMute = () => {
		const next = !muted;
		setMuted(next);
		setSoundMuted(next);
	};

	return (
		<header className="sticky top-0 z-[var(--z-sticky)] border-b border-border bg-bg/95 backdrop-blur">
			<div className="container-page flex h-14 items-center justify-between gap-2 sm:h-16">
				<Link to="/" className="flex min-w-0 items-center gap-2">
					<img
						src="/images/logo-img.png"
						alt="Logo Koperasi TWOSRA"
						width={32}
						height={32}
						className="h-8 w-8 shrink-0 rounded-control object-contain"
					/>
					<span className="hidden font-display text-base font-bold tracking-tight text-text min-[380px]:inline">
						Koperasi TWOSRA
					</span>
				</Link>

				<nav aria-label="Navigasi utama" className="hidden items-center gap-1 md:flex">
					<NavLink to="/" end className={navLinkClass}>
						Katalog
					</NavLink>
					<NavLink to="/lacak" className={navLinkClass}>
						Lacak pesanan
					</NavLink>
				</nav>

				<div className="flex items-center gap-1">
					<Link
						to="/lacak"
						aria-label="Lacak pesanan"
						className="grid h-10 w-10 place-items-center rounded-full text-text-muted transition-colors hover:bg-surface-muted hover:text-text md:hidden"
					>
						<Search aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
					</Link>
					<IconButton
						label={muted ? 'Nyalakan suara' : 'Bisukan suara'}
						variant="ghost"
						onClick={toggleMute}
					>
						{muted ? (
							<VolumeX aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
						) : (
							<Volume2 aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
						)}
					</IconButton>
					<IconButton
						label={isDarkMode(mode) ? 'Aktifkan tema terang' : 'Aktifkan tema gelap'}
						variant="ghost"
						onClick={toggle}
					>
						{isDarkMode(mode) ? (
							<Sun aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
						) : (
							<Moon aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
						)}
					</IconButton>
					<button
						type="button"
						onClick={open}
						aria-label={`Keranjang, ${count} item`}
						className="relative grid h-10 w-10 place-items-center rounded-full text-text transition-colors hover:bg-surface-muted"
					>
						<ShoppingCart aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
						{count > 0 ? (
							<span
								aria-hidden="true"
								className="tabular absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-bold text-on-primary"
							>
								{count > 99 ? '99+' : count}
							</span>
						) : null}
					</button>
				</div>
			</div>
		</header>
	);
}

function StudentFooter() {
	const {
		data: store,
		isLoading,
		isError
	} = useQuery({
		queryKey: queryKeys.store,
		queryFn: api.store,
		staleTime: 60_000
	});

	const status = isLoading
		? 'Memuat status layanan…'
		: isError
			? 'Status layanan tidak dapat dimuat'
			: store?.open
				? 'Sedang menerima pesanan'
				: 'Sementara ditutup';

	const waNumber =
		store?.admin_wa_number && isValidWaNumber(store.admin_wa_number)
			? normalizeWaNumber(store.admin_wa_number)
			: null;
	const operatingHours = formatOperatingHours(store?.open_time, store?.close_time);
	const waDisplay = store?.admin_wa_number ? formatWaNumber(store.admin_wa_number) : null;
	const waHref = waNumber
		? `https://wa.me/${waNumber.replace(/^0/, '62')}?text=${encodeURIComponent('Halo admin Koperasi TWOSRA, saya ingin bertanya.')}`
		: null;

	return (
		<footer className="mt-8 border-t border-border bg-surface-muted/60">
			<div className="container-page grid gap-6 py-8 sm:grid-cols-2 lg:grid-cols-4">
				<div>
					<div className="flex items-center gap-2">
						<img
							src="/images/logo-img.png"
							alt=""
							width={28}
							height={28}
							className="h-7 w-7 object-contain"
						/>
						<span className="font-display text-sm font-bold text-text">Koperasi TWOSRA</span>
					</div>
					<p className="mt-2 max-w-xs text-sm text-text-muted">
						Kebutuhan sekolah, dipesan online dan diambil di jam istirahat.
					</p>
				</div>
				<div>
					<p className="mono-label mb-2">Layanan</p>
					<p className="flex items-center gap-1.5 text-sm text-text">
						<span
							aria-hidden="true"
							className={cn(
								'mt-0.5 h-2 w-2 shrink-0 rounded-full',
								isError ? 'bg-text-subtle' : store?.open ? 'bg-success' : 'bg-danger'
							)}
						/>
						{status}
					</p>
					{operatingHours ? (
						<p className="mt-1 text-sm text-text-muted">Senin–Jumat, {operatingHours}</p>
					) : null}
					<p className="mt-1 text-sm text-text-muted">SMK TWOSRA · Ruang Koperasi</p>
				</div>
				<div>
					<p className="mono-label mb-2">Tautan</p>
					<ul className="space-y-1.5 text-sm">
						<li>
							<Link to="/" className="text-text-muted hover:text-text">
								Katalog produk
							</Link>
						</li>
						<li>
							<Link to="/lacak" className="text-text-muted hover:text-text">
								Lacak pesanan
							</Link>
						</li>
						<li>
							<Link to="/admin/login" className="text-text-muted hover:text-text">
								Masuk admin
							</Link>
						</li>
					</ul>
				</div>
				<div>
					<p className="mono-label mb-2">Butuh bantuan?</p>
					{store?.admin_wa_number && waHref && waDisplay ? (
						<a
							href={waHref}
							target="_blank"
							rel="noopener noreferrer"
							className="text-sm font-medium text-primary-text hover:underline"
						>
							WhatsApp {waDisplay}
						</a>
					) : (
						<p className="text-sm text-text-muted">Nomor admin belum diatur.</p>
					)}
					{store?.note ? <p className="mt-2 text-xs text-text-muted">{store.note}</p> : null}
				</div>
			</div>
			<div className="container-page border-t border-border py-4 text-xs text-text-muted">
				© {new Date().getFullYear()} Koperasi TWOSRA · Pembayaran diverifikasi manual oleh admin
			</div>
		</footer>
	);
}
