import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageOff, Package, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import type { ProductDto } from '@koperasi/shared';
import { ApiError, api } from '../../lib/api';
import { queryKeys } from '../../lib/query';
import { useToast } from '../../lib/toast';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState, ErrorState } from '../../components/ui/EmptyState';
import { IconButton } from '../../components/ui/IconButton';
import { Money } from '../../components/ui/Money';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProductImage } from '../../components/ui/ProductImage';
import { TableSkeleton } from '../../components/ui/Skeleton';
import { Table, TBody, TD, TH, THead, TR } from '../../components/ui/Table';
import { ProductFormModal } from '../../components/admin/ProductFormModal';

/** /admin/produk — tabel produk + modal tambah/edit + hapus dengan konfirmasi. */
export function ProductsPage() {
	const toast = useToast();
	const queryClient = useQueryClient();
	const [formOpen, setFormOpen] = useState(false);
	const [editing, setEditing] = useState<ProductDto | null>(null);
	const [deleting, setDeleting] = useState<ProductDto | null>(null);
	const [search, setSearch] = useState('');

	const {
		data: products,
		isLoading,
		isError,
		refetch,
		isFetching
	} = useQuery({
		queryKey: queryKeys.adminProducts,
		queryFn: api.adminProducts,
		staleTime: 30_000
	});

	const deleteMutation = useMutation({
		mutationFn: (product: ProductDto) => api.deleteProduct(product.id),
		onSuccess: () => {
			toast.success('Produk dihapus');
			setDeleting(null);
			void queryClient.invalidateQueries({ queryKey: queryKeys.adminProducts });
			// Katalog siswa memakai cache terpisah.
			void queryClient.invalidateQueries({ queryKey: queryKeys.products });
		},
		onError: (error) => {
			setDeleting(null);
			if (error instanceof ApiError && (error.code === 'CONFLICT' || error.status === 409)) {
				toast.error('Tidak bisa dihapus: masih ada reservasi aktif');
			} else {
				toast.error(error instanceof ApiError ? error.message : 'Produk gagal dihapus');
			}
		}
	});

	const filtered = useMemo(() => {
		const term = search.trim().toLowerCase();
		const all = products ?? [];
		if (!term) return all;
		return all.filter(
			(product) =>
				product.name.toLowerCase().includes(term) ||
				product.code.toLowerCase().includes(term) ||
				product.category.toLowerCase().includes(term)
		);
	}, [products, search]);

	const openCreate = () => {
		setEditing(null);
		setFormOpen(true);
	};

	const openEdit = (product: ProductDto) => {
		setEditing(product);
		setFormOpen(true);
	};

	return (
		<div className="space-y-4">
			<PageHeader
				title="Produk"
				description="Barang yang tampil di katalog siswa."
				eyebrow="Katalog"
				actions={
					<>
						<Button
							variant="secondary"
							size="sm"
							onClick={() => void refetch()}
							icon={
								<RefreshCw
									className={isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
									aria-hidden="true"
								/>
							}
						>
							Segarkan
						</Button>
						<Button
							size="sm"
							onClick={openCreate}
							icon={<Plus aria-hidden="true" className="h-4 w-4" />}
						>
							Tambah produk
						</Button>
					</>
				}
			/>

			<Card padding="md">
				<div className="relative">
					<label htmlFor="cari-produk-admin" className="sr-only">
						Cari produk
					</label>
					<Search
						aria-hidden="true"
						className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
						strokeWidth={1.75}
					/>
					<input
						id="cari-produk-admin"
						type="search"
						value={search}
						onChange={(event) => setSearch(event.target.value)}
						placeholder="Cari kode, nama, atau kategori"
						className="h-10 w-full rounded-control border border-border-strong bg-surface pl-9 pr-3 text-md text-text placeholder:text-text-subtle focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 sm:text-sm"
					/>
				</div>
				<p className="mt-2 text-xs text-text-muted">
					{products ? `${filtered.length} dari ${products.length} produk` : 'Memuat data produk…'}
				</p>
			</Card>

			{isLoading ? <TableSkeleton rows={6} columns={5} /> : null}

			{isError ? (
				<ErrorState
					title="Daftar produk gagal dimuat"
					message="Periksa koneksi lalu coba lagi."
					onRetry={() => void refetch()}
				/>
			) : null}

			{!isLoading && !isError && (products ?? []).length === 0 ? (
				<EmptyState
					icon={<Package aria-hidden="true" className="h-5 w-5" strokeWidth={1.5} />}
					title="Belum ada produk"
					description="Tambahkan barang pertama agar bisa dipesan siswa."
					action={
						<Button
							size="sm"
							onClick={openCreate}
							icon={<Plus aria-hidden="true" className="h-4 w-4" />}
						>
							Tambah produk
						</Button>
					}
				/>
			) : null}

			{!isLoading && !isError && (products ?? []).length > 0 && filtered.length === 0 ? (
				<EmptyState
					title="Tidak ada produk yang cocok"
					description={`Tidak ada hasil untuk “${search.trim()}”.`}
					action={
						<Button variant="secondary" size="sm" onClick={() => setSearch('')}>
							Hapus pencarian
						</Button>
					}
				/>
			) : null}

			{filtered.length > 0 ? (
				<>
					<div className="hidden md:block">
						<Table caption="Daftar produk">
							<THead>
								<TR>
									<TH>Produk</TH>
									<TH>Kategori</TH>
									<TH align="right">Harga</TH>
									<TH align="right">Stok</TH>
									<TH align="right">Tersedia</TH>
									<TH align="right">Aksi</TH>
								</TR>
							</THead>
							<TBody>
								{filtered.map((product) => (
									<TR key={product.id} interactive>
										<TD>
											<div className="flex items-center gap-3">
												<ProductThumb product={product} />
												<div className="min-w-0">
													<p className="truncate font-medium text-text">
														{product.name}
													</p>
													<p className="font-mono text-xs text-text-muted">
														{product.code}
													</p>
												</div>
											</div>
										</TD>
										<TD>
											<Badge tone="neutral">{product.category}</Badge>
										</TD>
										<TD align="right">
											<Money amount={product.price} size="sm" mono />
										</TD>
										<TD align="right" className="tabular">
											{product.stock}
										</TD>
										<TD align="right">
											<span
												className={
													product.available_stock <= 0
														? 'font-medium text-danger'
														: 'tabular'
												}
											>
												{product.available_stock}
											</span>
										</TD>
										<TD align="right">
											<div className="flex justify-end gap-1">
												<IconButton
													label={`Edit ${product.name}`}
													variant="ghost"
													size="sm"
													onClick={() => openEdit(product)}
												>
													<Pencil
														aria-hidden="true"
														className="h-4 w-4"
														strokeWidth={1.75}
													/>
												</IconButton>
												<IconButton
													label={`Hapus ${product.name}`}
													variant="ghost"
													size="sm"
													className="text-danger hover:bg-danger-soft"
													onClick={() => setDeleting(product)}
												>
													<Trash2
														aria-hidden="true"
														className="h-4 w-4"
														strokeWidth={1.75}
													/>
												</IconButton>
											</div>
										</TD>
									</TR>
								))}
							</TBody>
						</Table>
					</div>

					<ul className="space-y-2 md:hidden">
						{filtered.map((product) => (
							<li key={product.id} className="rounded-card border border-border bg-surface p-3">
								<div className="flex items-start gap-3">
									<ProductThumb product={product} />
									<div className="min-w-0 flex-1">
										<p className="font-medium text-text">{product.name}</p>
										<p className="font-mono text-xs text-text-muted">{product.code}</p>
										<div className="mt-1 flex flex-wrap items-center gap-1.5">
											<Badge tone="neutral">{product.category}</Badge>
											<Badge tone={product.available_stock <= 0 ? 'danger' : 'success'}>
												Tersedia {product.available_stock}
											</Badge>
										</div>
										<p className="mt-1 text-sm text-text">
											<Money amount={product.price} size="sm" strong />
										</p>
									</div>
								</div>
								<div className="mt-2 flex justify-end gap-2 border-t border-border pt-2">
									<Button
										variant="secondary"
										size="sm"
										onClick={() => openEdit(product)}
										icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
									>
										Edit
									</Button>
									<Button
										variant="dangerOutline"
										size="sm"
										onClick={() => setDeleting(product)}
										icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
									>
										Hapus
									</Button>
								</div>
							</li>
						))}
					</ul>
				</>
			) : null}

			<Alert tone="info">
				Perubahan kode/nama/kategori/harga dan penghapusan ditolak server bila masih ada reservasi
				aktif. Stok fisik tidak boleh lebih kecil dari jumlah reservasi.
			</Alert>

			<ProductFormModal open={formOpen} product={editing} onClose={() => setFormOpen(false)} />

			<ConfirmDialog
				open={deleting !== null}
				title="Hapus produk?"
				message={
					deleting
						? `Hapus produk “${deleting.name}” (${deleting.code})? Tindakan ini tidak bisa dibatalkan.`
						: ''
				}
				confirmLabel="Ya, hapus"
				loading={deleteMutation.isPending}
				onCancel={() => setDeleting(null)}
				onConfirm={() => {
					if (deleting) deleteMutation.mutate(deleting);
				}}
			/>
		</div>
	);
}

function ProductThumb({ product }: { product: ProductDto }) {
	return (
		<div className="h-10 w-10 shrink-0 overflow-hidden rounded-control border border-border bg-surface-muted">
			{product.image_url ? (
				<ProductImage
					src={product.image_url}
					alt=""
					width={40}
					height={40}
					className="h-full w-full object-cover"
				/>
			) : (
				<div className="grid h-full w-full place-items-center text-text-subtle">
					<ImageOff aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
				</div>
			)}
		</div>
	);
}
