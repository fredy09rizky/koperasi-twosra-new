import { AUDIT_RETENTION_DAYS } from '../lib/constants';
import { nowSql } from '../lib/time';
import { purgeExpiredRateLimits } from '../lib/rate-limit';
import { purgeOldAuditLogs } from '../db/audit';

export type CleanupReport = {
	expired_orders: number;
	released_reservations: number;
	rate_limit_rows: number;
	audit_rows: number;
};

/**
 * Pekerjaan cron tiap 10 menit:
 * 1. pesanan aktif yang lewat expires_at menjadi KEDALUWARSA + lepas reservasi;
 * 2. hapus window rate limit kedaluwarsa;
 * 3. hapus audit log lebih tua dari batas retensi.
 */
export async function runCleanup(db: D1Database, now: Date = new Date()): Promise<CleanupReport> {
	const nowText = nowSql(now);

	const batchResults = await db.batch([
		db
			.prepare(
				`UPDATE orders SET status = 'KEDALUWARSA', updated_at = ?
				 WHERE status IN ('MENUNGGU_PEMBAYARAN', 'MENUNGGU_VERIFIKASI', 'DITOLAK')
				   AND expires_at <= ?`
			)
			.bind(nowText, nowText),
		db
			.prepare(
				`UPDATE stock_reservations
				 SET status = 'RELEASED', released_at = ?, release_reason = 'EXPIRED'
				 WHERE status = 'RESERVED'
				   AND (
				   	expires_at <= ?
				   	OR EXISTS (
				   		SELECT 1 FROM orders o
				   		WHERE o.id = stock_reservations.order_id AND o.status = 'KEDALUWARSA'
				   	)
				   )`
			)
			.bind(nowText, nowText)
	]);

	const [rateLimitRows, auditRows] = await Promise.all([
		purgeExpiredRateLimits(db, now),
		purgeOldAuditLogs(db, AUDIT_RETENTION_DAYS)
	]);

	return {
		expired_orders: Number(batchResults[0]?.meta.changes ?? 0),
		released_reservations: Number(batchResults[1]?.meta.changes ?? 0),
		rate_limit_rows: rateLimitRows,
		audit_rows: auditRows
	};
}
