import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, Package, Search, ShoppingBasket } from 'lucide-react';
import { DEFAULT_CATEGORIES, formatOperatingHours } from '@koperasi/shared';
import type { ProductDto } from '@koperasi/shared';
import { api } from '../../lib/api';
import { useCart } from '../../lib/cart';
import { useCartSheet } from '../../lib/cart-sheet';
import { queryKeys } from '../../lib/query';
import { cn } from '../../lib/cn';
import { Alert } from '../../components/ui/Alert';
import { Button, buttonClass } from '../../components/ui/Button';
import { EmptyState, ErrorState } from '../../components/ui/EmptyState';
import { Money } from '../../components/ui/Money';
import { ProductImage } from '../../components/ui/ProductImage';
import { ProductGridSkeleton } from '../../components/ui/Skeleton';

type SortKey = 'newest' | 'oldest' | 'name_asc' | 'price_asc' | 'price_desc' | 'stock_desc';

const SORT_OPTIONS: readonly { value: SortKey; label: string }[] = [
	{ value: 'newest', label: 'Terbaru' },
	{ value: 'oldest', label: 'Terlama' },
	{ value: 'name_asc', label: 'Nama A–Z' },
	{ value: 'price_asc', label: 'Harga termurah' },
	{ value: 'price_desc', label: 'Harga termahal' },
	{ value: 'stock_desc', label: 'Stok terbanyak' }
];

function sortProducts(products: ProductDto[], sort: SortKey): ProductDto[] {
	const sorted = [...products];
	sorted.sort((a, b) => {
		switch (sort) {
			case 'oldest':
				return (a.created_at ?? '').localeCompare(b.created_at ?? '') || b.id - a.id;
			case 'name_asc':
				return a.name.localeCompare(b.name, 'id-ID');
			case 'price_asc':
				return a.price - b.price || b.id - a.id;
			case 'price_desc':
				return b.price - a.price || b.id - a.id;
			case 'stock_desc':
				return b.available_stock - a.available_stock || b.id - a.id;
			case 'newest':
			default:
				return (b.created_at ?? '').localeCompare(a.created_at ?? '') || b.id - a.id;
		}
	});
	return sorted;
}

/** Katalog siswa: hero ringkas, filter kategori, pencarian + sortir, grid produk, sheet keranjang. */
export function CatalogPage() {
	const {
		data: products,
		isLoading,
		isError,
		refetch
	} = useQuery({
		queryKey: queryKeys.products,
		queryFn: api.products,
		staleTime: 60_000,
		// Stok bergerak cepat; segarkan katalog saat pengguna kembali ke tab ini.
		refetchOnWindowFocus: true
	});
	const { data: store, isError: storeError } = useQuery({
		queryKey: queryKeys.store,
		queryFn: api.store,
		staleTime: 60_000
	});

	const [search, setSearch] = useState('');
	const [category, setCategory] = useState('all');
	const [sort, setSort] = useState<SortKey>('newest');
	const { revalidate } = useCart();

	// Sinkronkan keranjang dengan stok/harga terbaru saat katalog dimuat ulang.
	useEffect(() => {
		if (products && products.length > 0) revalidate(products);
	}, [products, revalidate]);

	const categories = useMemo(() => {
		const fromProducts = new Set((products ?? []).map((product) => product.category));
		const ordered = DEFAULT_CATEGORIES.filter((item) => fromProducts.has(item));
		const extras = [...fromProducts]
			.filter((item) => !DEFAULT_CATEGORIES.some((known) => known === item))
			.sort();
		return [...ordered, ...extras];
	}, [products]);

	const filtered = useMemo(() => {
		const all = products ?? [];
		const term = search.trim().toLowerCase();
		const result = all.filter((product) => {
			const matchesCategory = category === 'all' || product.category === category;
			const matchesSearch =
				term.length === 0 ||
				product.name.toLowerCase().includes(term) ||
				product.category.toLowerCase().includes(term) ||
				product.code.toLowerCase().includes(term);
			return matchesCategory && matchesSearch;
		});
		return sortProducts(result, sort);
	}, [products, search, category, sort]);

	const resetFilter = () => {
		setSearch('');
		setCategory('all');
	};

	const hasFilter = search.trim().length > 0 || category !== 'all';
	const operatingHours = formatOperatingHours(store?.open_time, store?.close_time);

	return (
		<div className="container-page">
			{/* Hero ringkas: satu janji + satu aksi */}
			<section className="grid gap-4 py-5 sm:py-7 lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center lg:gap-8">
				<div className="max-w-xl">
					<p className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-text-muted">
						<span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary" />
						Pesan online · ambil di sekolah
					</p>
					<h1 className="mt-3 text-3xl font-bold leading-[1.12] tracking-tight text-text sm:text-4xl">
						Kebutuhan sekolah, tinggal pesan dari HP.
					</h1>
					<p className="mt-2 text-sm text-text-muted sm:text-base">
						Bayar pakai QRIS, ambil di jam istirahat tanpa antre.
					</p>
					<div className="mt-4 flex flex-wrap items-center gap-3">
						<a href="#produk" className={buttonClass({ variant: 'primary', size: 'lg' })}>
							Lihat produk
							<ArrowRight aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
						</a>
						{operatingHours ? (
							<span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
								<Clock aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
								Senin–Jumat, {operatingHours}
							</span>
						) : null}
					</div>
				</div>
				<img
					src="/images/koperasi-landscape.webp"
					alt="Suasana koperasi sekolah TWOSRA"
					width={840}
					height={520}
					loading="eager"
					decoding="async"
					className="hidden aspect-[8/5] w-full rounded-card border border-border object-cover lg:block"
				/>
			</section>

			{storeError ? (
				<Alert tone="warning" title="Status toko belum bisa dimuat" className="mb-4">
					Katalog tetap bisa dilihat. Coba muat ulang sebentar lagi.
				</Alert>
			) : store && !store.open ? (
				<Alert tone="warning" title="Koperasi sedang tutup" className="mb-4">
					Kamu masih bisa melihat katalog. Checkout dibuka lagi saat koperasi buka.
					{store.note ? ` ${store.note}` : ''}
				</Alert>
			) : null}

			<section id="produk" aria-labelledby="judul-produk" className="scroll-mt-20">
				<div className="flex flex-wrap items-baseline justify-between gap-2">
					<h2 id="judul-produk" className="text-xl font-semibold text-text">
						Produk tersedia
					</h2>
					{products ? (
						<p className="text-xs text-text-muted">
							{filtered.length} dari {products.length} produk
						</p>
					) : null}
				</div>

				{/* Pencarian + sortir satu baris; label tetap ada untuk pembaca layar */}
				<div className="mt-3 flex items-center gap-2">
					<div className="relative min-w-0 flex-1">
						<label htmlFor="cari-produk" className="sr-only">
							Cari produk
						</label>
						<Search
							aria-hidden="true"
							className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
							strokeWidth={1.75}
						/>
						<input
							id="cari-produk"
							type="search"
							value={search}
							onChange={(event) => setSearch(event.target.value)}
							placeholder="Cari barang atau kategori"
							className="h-10 w-full rounded-control border border-border-strong bg-surface pl-9 pr-3 text-md text-text placeholder:text-text-subtle focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
						/>
					</div>
					<div className="relative w-36 shrink-0 sm:w-44">
						<label htmlFor="urutkan-produk" className="sr-only">
							Urutkan produk
						</label>
						<select
							id="urutkan-produk"
							value={sort}
							onChange={(event) => setSort(event.target.value as SortKey)}
							className="h-10 w-full appearance-none rounded-control border border-border-strong bg-surface pl-3 pr-8 text-sm text-text focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
						>
							{SORT_OPTIONS.map((option) => (
								<option key={option.value} value={option.value}>
									{option.label}
								</option>
							))}
						</select>
						<svg
							aria-hidden="true"
							viewBox="0 0 20 20"
							className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
						>
							<path
								d="m5 7 5 6 5-6"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.6"
								strokeLinecap="round"
							/>
						</svg>
					</div>
				</div>

				{/* Filter kategori: scroll horizontal, chip aktif selalu terlihat */}
				<div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
					<button
						type="button"
						aria-pressed={category === 'all'}
						onClick={() => setCategory('all')}
						className={cn(
							'h-8 flex-none rounded-full border px-3.5 text-sm font-medium transition-colors',
							category === 'all'
								? 'border-ink bg-ink text-on-ink'
								: 'border-border-strong bg-transparent text-text hover:bg-surface-muted'
						)}
					>
						Semua
					</button>
					{categories.map((item) => (
						<button
							key={item}
							type="button"
							aria-pressed={category === item}
							onClick={() => setCategory(item)}
							className={cn(
								'h-8 flex-none rounded-full border px-3.5 text-sm font-medium transition-colors',
								category === item
									? 'border-ink bg-ink text-on-ink'
									: 'border-border-strong bg-transparent text-text hover:bg-surface-muted'
							)}
						>
							{item}
						</button>
					))}
				</div>

				<div className="mt-4 sm:mt-5">
					{isLoading ? <ProductGridSkeleton /> : null}

					{isError ? (
						<ErrorState
							title="Katalog tidak bisa dimuat"
							message="Periksa koneksi internet lalu coba lagi."
							onRetry={() => void refetch()}
						/>
					) : null}

					{!isLoading && !isError && (products ?? []).length === 0 ? (
						<EmptyState
							icon={<Package aria-hidden="true" className="h-5 w-5" strokeWidth={1.5} />}
							title="Belum ada produk"
							description="Admin koperasi belum menambahkan barang. Coba lagi nanti."
						/>
					) : null}

					{!isLoading && !isError && (products ?? []).length > 0 && filtered.length === 0 ? (
						<EmptyState
							icon={<Search aria-hidden="true" className="h-5 w-5" strokeWidth={1.5} />}
							title="Tidak ada hasil"
							description={`Tidak ada produk untuk "${search.trim() || category}".`}
							action={
								<Button variant="secondary" size="sm" onClick={resetFilter}>
									Reset filter
								</Button>
							}
						/>
					) : null}

					{filtered.length > 0 ? (
						<ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
							{filtered.map((product) => (
								<ProductCard key={product.id} product={product} />
							))}
						</ul>
					) : null}

					{hasFilter && filtered.length > 0 ? (
						<p className="mt-3 text-xs text-text-muted">
							Menampilkan hasil filter.{' '}
							<button
								type="button"
								onClick={resetFilter}
								className="font-medium text-primary-text hover:underline"
							>
								Reset filter
							</button>
						</p>
					) : null}
				</div>
			</section>

			<StickyCartBar />
		</div>
	);
}

function ProductCard({ product }: { product: ProductDto }) {
	const { add, lines } = useCart();
	const inCart = lines.find((line) => line.code === product.code);
	const soldOut = product.available_stock <= 0;
	const lowStock = !soldOut && product.available_stock <= 5;

	return (
		<li className="flex flex-col rounded-card border border-border bg-surface p-2.5">
			<div className="relative aspect-square w-full overflow-hidden rounded-control border border-border bg-surface-muted">
				{product.image_url ? (
					<ProductImage
						src={product.image_url}
						alt={`Foto ${product.name}`}
						width={400}
						height={400}
						className="h-full w-full object-cover"
					/>
				) : (
					<div className="grid h-full w-full place-items-center text-text-subtle">
						<Package aria-hidden="true" className="h-7 w-7" strokeWidth={1.25} />
					</div>
				)}
				{soldOut ? (
					<span className="absolute left-2 top-2 rounded-full bg-ink/85 px-2 py-0.5 text-[11px] font-semibold text-on-ink">
						Stok habis
					</span>
				) : null}
			</div>

			<p className="mt-2 truncate text-xs text-text-muted">{product.category}</p>
			<h3
				className="clamp-2 mt-0.5 min-h-[2.5rem] text-sm font-medium leading-snug text-text"
				title={product.name}
			>
				{product.name}
			</h3>
			<div className="mt-1.5 flex items-baseline justify-between gap-2">
				<Money amount={product.price} strong />
				<span
					className={cn(
						'text-xs',
						soldOut ? 'text-danger' : lowStock ? 'text-warning' : 'text-text-muted'
					)}
				>
					{soldOut ? 'Habis' : `Sisa ${product.available_stock}`}
				</span>
			</div>

			<Button
				size="sm"
				block
				variant={soldOut ? 'secondary' : 'primary'}
				disabled={soldOut}
				onClick={() => add(product)}
				className="mt-2.5"
				icon={<ShoppingBasket aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />}
			>
				{soldOut ? 'Habis' : inCart ? `Tambah (${inCart.quantity})` : 'Tambah'}
			</Button>
		</li>
	);
}

/** Bar keranjang menempel di bawah (mobile) agar total & CTA selalu terjangkau. */
export function StickyCartBar() {
	const { count, subtotal, lines } = useCart();
	const { open } = useCartSheet();

	if (count === 0) return null;

	return (
		<div className="fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t border-border bg-surface/95 px-4 py-3 backdrop-blur sm:hidden">
			<div className="flex items-center justify-between gap-3">
				<div className="min-w-0">
					<p className="text-xs text-text-muted">
						{count} unit · {lines.length} jenis
					</p>
					<Money amount={subtotal} size="md" strong />
				</div>
				<Button
					variant="primary"
					onClick={open}
					icon={<ShoppingBasket aria-hidden="true" className="h-4 w-4" />}
				>
					Keranjang
				</Button>
			</div>
		</div>
	);
}
