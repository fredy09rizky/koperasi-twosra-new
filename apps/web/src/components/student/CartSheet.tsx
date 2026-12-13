import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Minus, Plus, ShoppingBasket, Trash2 } from 'lucide-react';
import { LIMITS } from '@koperasi/shared';
import { api } from '../../lib/api';
import { useCart } from '../../lib/cart';
import { useCartSheet } from '../../lib/cart-sheet';
import { queryKeys } from '../../lib/query';
import { Alert } from '../ui/Alert';
import { Button, buttonClass } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { IconButton } from '../ui/IconButton';
import { Modal } from '../ui/Modal';
import { Money } from '../ui/Money';
import { ProductImage } from '../ui/ProductImage';
import { cn } from '../../lib/cn';

/** Sheet keranjang: ubah jumlah, hapus item, subtotal, lanjut ke checkout. */
export function CartSheet() {
	const { isOpen, close } = useCartSheet();
	const { lines, count, subtotal, increment, decrement, remove, clear } = useCart();
	const [confirmClear, setConfirmClear] = useState(false);
	const { data: store, isLoading: isStoreLoading } = useQuery({
		queryKey: queryKeys.store,
		queryFn: api.store,
		staleTime: 60_000
	});

	const storeOpen = store?.open === true;
	const canCheckout = lines.length > 0 && storeOpen;

	return (
		<>
			<Modal
				open={isOpen}
				onClose={close}
				title="Keranjang"
				description={count > 0 ? `${count} unit · ${lines.length} jenis barang` : undefined}
				footer={
					lines.length > 0 ? (
						<>
							<Button
								variant="ghost"
								onClick={() => setConfirmClear(true)}
								icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
							>
								Kosongkan
							</Button>
							{canCheckout ? (
								<Link
									to="/checkout"
									onClick={close}
									className={buttonClass({ variant: 'primary' })}
								>
									Lanjut ke checkout
								</Link>
							) : (
								<Button variant="primary" disabled>
									{isStoreLoading
										? 'Memuat status toko…'
										: storeOpen
											? 'Keranjang kosong'
											: 'Koperasi tutup'}
								</Button>
							)}
						</>
					) : null
				}
			>
				{lines.length === 0 ? (
					<EmptyState
						icon={<ShoppingBasket aria-hidden="true" className="h-5 w-5" strokeWidth={1.5} />}
						title="Keranjang masih kosong"
						description="Pilih barang dari katalog dulu, ya."
						action={
							<Link
								to="/"
								onClick={close}
								className={buttonClass({ variant: 'primary', size: 'sm' })}
							>
								Mulai belanja
							</Link>
						}
					/>
				) : (
					<div className="space-y-3">
						{!isStoreLoading && !storeOpen ? (
							<Alert tone="warning" title="Koperasi sedang tutup">
								Kamu bisa menyiapkan keranjang, checkout dibuka saat koperasi buka lagi.
							</Alert>
						) : null}
						<ul className="divide-y divide-border">
							{lines.map((line) => {
								const maxQty = Math.min(line.stock, LIMITS.MAX_QUANTITY_PER_ITEM);
								return (
									<li key={line.code} className="flex gap-3 py-3 first:pt-0">
										<div className="h-16 w-16 shrink-0 overflow-hidden rounded-control border border-border bg-surface-muted">
											{line.image_url ? (
												<ProductImage
													src={line.image_url}
													alt=""
													width={64}
													height={64}
													className="h-full w-full object-cover"
												/>
											) : (
												<div className="grid h-full w-full place-items-center text-text-subtle">
													<ShoppingBasket
														aria-hidden="true"
														className="h-5 w-5"
														strokeWidth={1.5}
													/>
												</div>
											)}
										</div>
										<div className="min-w-0 flex-1">
											<p className="text-sm font-medium leading-snug text-text clamp-2">
												{line.name}
											</p>
											<p className="mt-0.5 text-xs text-text-muted">
												<Money amount={line.price} size="xs" muted /> · stok{' '}
												{line.stock}
											</p>
											<div className="mt-2 flex items-center justify-between gap-2">
												<div className="inline-flex items-center rounded-control border border-border-strong">
													<button
														type="button"
														onClick={() => decrement(line.code)}
														aria-label={`Kurangi jumlah ${line.name}`}
														disabled={line.quantity <= 1}
														className="grid h-11 w-11 place-items-center rounded-l-control text-text-muted transition-colors hover:bg-surface-muted disabled:opacity-40 sm:h-8 sm:w-8"
													>
														<Minus
															aria-hidden="true"
															className="h-3.5 w-3.5"
															strokeWidth={2}
														/>
													</button>
													<span className="tabular w-8 text-center text-sm font-medium">
														{line.quantity}
													</span>
													<button
														type="button"
														onClick={() => increment(line.code)}
														aria-label={`Tambah jumlah ${line.name}`}
														disabled={line.quantity >= maxQty}
														className="grid h-11 w-11 place-items-center rounded-r-control text-text-muted transition-colors hover:bg-surface-muted disabled:opacity-40 sm:h-8 sm:w-8"
													>
														<Plus
															aria-hidden="true"
															className="h-3.5 w-3.5"
															strokeWidth={2}
														/>
													</button>
												</div>
												<div className="flex items-center gap-1">
													<Money
														amount={line.price * line.quantity}
														size="sm"
														strong
													/>
													<IconButton
														label={`Hapus ${line.name} dari keranjang`}
														variant="ghost"
														size="sm"
														onClick={() => remove(line.code)}
													>
														<Trash2
															aria-hidden="true"
															className="h-4 w-4"
															strokeWidth={1.75}
														/>
													</IconButton>
												</div>
											</div>
										</div>
									</li>
								);
							})}
						</ul>

						<div className={cn('flex items-center justify-between border-t border-border pt-3')}>
							<span className="text-sm text-text-muted">Subtotal</span>
							<Money amount={subtotal} size="lg" strong />
						</div>
						<p className="text-xs text-text-muted">
							Kode unik 1–99 ditambahkan server saat pesanan dibuat. Total akhir muncul di
							halaman pembayaran.
						</p>
					</div>
				)}
			</Modal>

			<ConfirmDialog
				open={confirmClear}
				title="Kosongkan keranjang?"
				message={`Hapus semua ${count} unit dari ${lines.length} jenis barang di keranjang? Tindakan ini tidak bisa dibatalkan.`}
				confirmLabel="Ya, kosongkan"
				onCancel={() => setConfirmClear(false)}
				onConfirm={() => {
					setConfirmClear(false);
					clear();
				}}
			/>
		</>
	);
}
