import type { ProductInput } from '@koperasi/shared';

export type ProductRow = {
	id: number;
	code: string;
	name: string;
	price: number;
	category: string;
	image_url: string | null;
	stock: number;
	created_at: string;
};

export type ProductWithReservedRow = ProductRow & { reserved_qty: number };

const PRODUCT_COLUMNS = `p.id, p.code, p.name, p.price, p.category, p.image_url, p.stock, p.created_at`;
const RESERVED_SUBQUERY = `COALESCE((
	SELECT SUM(r.quantity) FROM stock_reservations r
	WHERE r.product_code = p.code AND r.status = 'RESERVED' AND r.expires_at > ?
), 0)`;

/** Katalog publik: stok tersedia dihitung dari stok fisik dikurangi reservasi aktif. */
export async function listPublicProducts(db: D1Database, nowSql: string): Promise<ProductWithReservedRow[]> {
	const result = await db
		.prepare(
			`SELECT ${PRODUCT_COLUMNS}, ${RESERVED_SUBQUERY} AS reserved_qty
			 FROM products p
			 ORDER BY p.category COLLATE NOCASE, p.name COLLATE NOCASE`
		)
		.bind(nowSql)
		.all<ProductWithReservedRow>();
	return result.results;
}

/** Daftar admin: stok fisik + jumlah yang sedang direservasi. */
export async function listAdminProducts(db: D1Database, nowSql: string): Promise<ProductWithReservedRow[]> {
	return listPublicProducts(db, nowSql);
}

export async function getProductsByCodes(db: D1Database, codes: readonly string[]): Promise<ProductRow[]> {
	if (codes.length === 0) return [];
	const placeholders = codes.map(() => '?').join(', ');
	const result = await db
		.prepare(`SELECT ${PRODUCT_COLUMNS} FROM products p WHERE p.code IN (${placeholders})`)
		.bind(...codes)
		.all<ProductRow>();
	return result.results;
}

export async function getProductById(db: D1Database, id: number): Promise<ProductRow | null> {
	return db
		.prepare(`SELECT ${PRODUCT_COLUMNS} FROM products p WHERE p.id = ?`)
		.bind(id)
		.first<ProductRow>();
}

export async function createProduct(db: D1Database, input: ProductInput, nowSql: string): Promise<number> {
	const row = await db
		.prepare(
			`INSERT INTO products (code, name, price, category, image_url, stock, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			 RETURNING id`
		)
		.bind(
			input.code,
			input.name,
			input.price,
			input.category,
			input.image_url ?? null,
			input.stock,
			nowSql,
			nowSql
		)
		.first<{ id: number }>();
	return Number(row?.id ?? 0);
}

/**
 * Update produk dengan dua penjaga:
 * 1. stok baru tidak boleh lebih kecil dari reservasi aktif;
 * 2. bila ada reservasi aktif, field immutable (code/name/category/price) tidak boleh berubah.
 * Kedua penjaga dihitung ulang **di dalam SQL yang sama** (bukan dari angka yang dibaca
 * sebelumnya) agar reservasi yang masuk di antara dua langkah tetap terdeteksi.
 * Mengembalikan jumlah baris yang berubah (0 = konflik).
 */
export async function updateProductGuarded(
	db: D1Database,
	id: number,
	input: ProductInput,
	old: ProductRow,
	nowSql: string
): Promise<number> {
	const result = await db
		.prepare(
			`UPDATE products
			 SET code = ?, name = ?, price = ?, category = ?, image_url = ?, stock = ?, updated_at = ?
			 WHERE id = ?
			   AND (SELECT COALESCE(SUM(quantity), 0) FROM stock_reservations
			        WHERE product_code = ? AND status = 'RESERVED' AND expires_at > ?) <= ?
			   AND (
			   	(SELECT COALESCE(SUM(quantity), 0) FROM stock_reservations
			   	 WHERE product_code = ? AND status = 'RESERVED' AND expires_at > ?) = 0
			   	OR (code = ? AND name = ? AND category = ? AND price = ?)
			   )`
		)
		.bind(
			input.code,
			input.name,
			input.price,
			input.category,
			input.image_url ?? null,
			input.stock,
			nowSql,
			id,
			old.code,
			nowSql,
			input.stock,
			old.code,
			nowSql,
			old.code,
			old.name,
			old.category,
			old.price
		)
		.run();
	return Number(result.meta.changes ?? 0);
}

/** Hapus produk hanya bila tidak ada reservasi aktif. 0 = ditolak. */
export async function deleteProductGuarded(
	db: D1Database,
	id: number,
	code: string,
	nowSql: string
): Promise<number> {
	const result = await db
		.prepare(
			`DELETE FROM products
			 WHERE id = ?
			   AND NOT EXISTS (
			   	SELECT 1 FROM stock_reservations
			   	WHERE product_code = ? AND status = 'RESERVED' AND expires_at > ?
			   )`
		)
		.bind(id, code, nowSql)
		.run();
	return Number(result.meta.changes ?? 0);
}

/** Total kuantitas reservasi aktif untuk satu kode produk. */
export async function countActiveReservations(db: D1Database, code: string, nowSql: string): Promise<number> {
	const row = await db
		.prepare(
			`SELECT COALESCE(SUM(quantity), 0) AS qty FROM stock_reservations
			 WHERE product_code = ? AND status = 'RESERVED' AND expires_at > ?`
		)
		.bind(code, nowSql)
		.first<{ qty: number }>();
	return Number(row?.qty ?? 0);
}

/** Apakah error insert produk karena kode duplikat. */
export function isDuplicateProductCodeError(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error);
	return /UNIQUE constraint failed: products\.code/i.test(message);
}
