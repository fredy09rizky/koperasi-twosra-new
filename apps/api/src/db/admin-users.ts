export type AdminUserRow = {
	id: number;
	username: string;
	password_hash: string;
	active_session_id: string | null;
	last_login_at: string | null;
};

const ADMIN_COLUMNS = 'id, username, password_hash, active_session_id, last_login_at';

export async function findAdminByUsername(db: D1Database, username: string): Promise<AdminUserRow | null> {
	return db
		.prepare(`SELECT ${ADMIN_COLUMNS} FROM admin_users WHERE username = ?`)
		.bind(username)
		.first<AdminUserRow>();
}

/** Login sukses: rotasi `active_session_id` sehingga sesi lama otomatis gugur. */
export async function recordAdminLogin(
	db: D1Database,
	username: string,
	sessionId: string,
	ip: string,
	device: string,
	nowSql: string
): Promise<void> {
	await db
		.prepare(
			`UPDATE admin_users
			 SET active_session_id = ?, last_login_ip = ?, last_login_device = ?, last_login_at = ?
			 WHERE username = ?`
		)
		.bind(sessionId, ip, device, nowSql, username)
		.run();
}

/** Logout hanya membersihkan sesi bila masih sesi yang sama. */
export async function clearAdminSession(db: D1Database, username: string, sessionId: string): Promise<void> {
	await db
		.prepare(
			'UPDATE admin_users SET active_session_id = NULL WHERE username = ? AND active_session_id = ?'
		)
		.bind(username, sessionId)
		.run();
}

/** Ganti password: hash baru + hapus semua sesi aktif. */
export async function updateAdminPassword(
	db: D1Database,
	username: string,
	passwordHash: string
): Promise<void> {
	await db
		.prepare('UPDATE admin_users SET password_hash = ?, active_session_id = NULL WHERE username = ?')
		.bind(passwordHash, username)
		.run();
}

export async function getAdminSession(
	db: D1Database,
	username: string
): Promise<{ username: string; last_login_at: string | null } | null> {
	return db
		.prepare('SELECT username, last_login_at FROM admin_users WHERE username = ?')
		.bind(username)
		.first<{ username: string; last_login_at: string | null }>();
}
