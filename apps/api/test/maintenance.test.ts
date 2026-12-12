import { describe, expect, it } from 'vitest';
import { consumeRateLimit, purgeExpiredRateLimits, rateLimitKey } from '../src/lib/rate-limit';
import { runCleanup } from '../src/services/cleanup';

type Captured = { sql: string; params: unknown[] };

/** D1 palsu minimal untuk menguji SQL/limit tanpa database nyata. */
function createFakeDb(options: {
	returnedRow?: { count: number; reset_at: number } | null;
	changes?: { orders: number; reservations: number; rate: number; audit: number };
}): { db: D1Database; captured: Captured[] } {
	const captured: Captured[] = [];
	const changes = options.changes ?? { orders: 2, reservations: 5, rate: 3, audit: 4 };

	const db = {
		prepare(sql: string) {
			const record: Captured = { sql, params: [] };
			captured.push(record);
			const statement = {
				bind(...params: unknown[]) {
					record.params = params;
					return statement;
				},
				async first() {
					return options.returnedRow ?? null;
				},
				async all() {
					return { success: true, results: [], meta: { changes: 0 } };
				},
				async run() {
					let count = 0;
					if (sql.includes('rate_limit_windows')) count = changes.rate;
					if (sql.includes('audit_logs')) count = changes.audit;
					return { success: true, results: [], meta: { changes: count } };
				}
			};
			return statement;
		},
		async batch(statements: unknown[]) {
			return statements.map((_, index) => ({
				success: true,
				results: [],
				meta: { changes: index === 0 ? changes.orders : changes.reservations }
			}));
		}
	} as unknown as D1Database;

	return { db, captured };
}

describe('rate limit D1', () => {
	it('membuat key per namespace + subject (IP atau IP:token)', () => {
		expect(rateLimitKey('order-create', '1.2.3.4')).toBe('order-create:1.2.3.4');
		expect(rateLimitKey('order-read', '1.2.3.4:token-rahasia')).toBe('order-read:1.2.3.4:token-rahasia');
	});

	it('mengizinkan permintaan selama di bawah batas', async () => {
		const { db } = createFakeDb({ returnedRow: { count: 3, reset_at: 1_000 } });
		const decision = await consumeRateLimit(db, 'order-create', '1.2.3.4', new Date(600_000));
		expect(decision.allowed).toBe(true);
	});

	it('menolak dengan retry_after_seconds setelah batas terlampaui', async () => {
		const now = new Date(600_000);
		const { db } = createFakeDb({ returnedRow: { count: 61, reset_at: 660 } });
		const decision = await consumeRateLimit(db, 'order-create', '1.2.3.4', now);
		expect(decision.allowed).toBe(false);
		if (!decision.allowed) {
			expect(decision.retryAfterSeconds).toBe(60);
		}
	});

	it('membersihkan window yang sudah kedaluwarsa', async () => {
		const { db, captured } = createFakeDb({ changes: { orders: 0, reservations: 0, rate: 7, audit: 0 } });
		expect(await purgeExpiredRateLimits(db)).toBe(7);
		expect(captured[0]?.sql).toContain('DELETE FROM rate_limit_windows');
	});
});

describe('cleanup cron', () => {
	it('menjalankan batch kedaluwarsa + housekeeping dan melaporkan jumlahnya', async () => {
		const { db, captured } = createFakeDb({
			changes: { orders: 2, reservations: 5, rate: 3, audit: 4 }
		});
		const report = await runCleanup(db, new Date('2026-12-12T02:00:00Z'));
		expect(report).toEqual({
			expired_orders: 2,
			released_reservations: 5,
			rate_limit_rows: 3,
			audit_rows: 4
		});

		const allSql = captured.map((entry) => entry.sql).join('\n');
		expect(allSql).toContain("status = 'KEDALUWARSA'");
		expect(allSql).toContain("status = 'RELEASED'");
		expect(allSql).toContain('rate_limit_windows');
		expect(allSql).toContain('audit_logs');
	});
});
