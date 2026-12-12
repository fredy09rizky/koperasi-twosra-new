export type AuditLogInput = {
	actor: string;
	action: string;
	target?: string | null;
	detail?: string | null;
	ip?: string | null;
	nowSql: string;
};

/** Catat aktivitas admin / event keamanan. */
export async function insertAuditLog(db: D1Database, input: AuditLogInput): Promise<void> {
	await db
		.prepare(
			`INSERT INTO audit_logs (actor, action, target, detail, ip, created_at)
			 VALUES (?, ?, ?, ?, ?, ?)`
		)
		.bind(
			input.actor,
			input.action,
			input.target ?? null,
			input.detail ?? null,
			input.ip ?? null,
			input.nowSql
		)
		.run();
}

/**
 * Catat audit tanpa pernah menggagalkan aksi utama.
 * Dipakai pada aksi yang datanya sudah tersimpan (login, ubah pengaturan, ganti password).
 */
export async function insertAuditLogSafe(db: D1Database, input: AuditLogInput): Promise<void> {
	try {
		await insertAuditLog(db, input);
	} catch {
		// Audit log bersifat pelengkap; kegagalannya cukup diabaikan.
	}
}

/** Hapus audit log lebih tua dari jumlah hari yang ditentukan (cron). */
export async function purgeOldAuditLogs(db: D1Database, retentionDays: number): Promise<number> {
	const modifier = `-${retentionDays} days`;
	const result = await db
		.prepare(`DELETE FROM audit_logs WHERE created_at <= datetime('now', ?)`)
		.bind(modifier)
		.run();
	return Number(result.meta.changes ?? 0);
}
