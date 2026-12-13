/** Patch pengaturan: hanya field yang ada (bukan `undefined`) yang ditulis ke DB. */
export type SettingsPatch = {
	store_open: boolean;
	store_note?: string | null;
	qris_payload?: string;
	qris_merchant_name?: string | null;
	admin_wa_number?: string | null;
	open_time?: string | null;
	close_time?: string | null;
};

export type SettingsRow = {
	store_open: number;
	store_note: string | null;
	qris_payload: string | null;
	qris_merchant_name: string | null;
	qris_image_key: string | null;
	admin_wa_number: string | null;
	open_time: string | null;
	close_time: string | null;
	updated_at: string | null;
	updated_by: string | null;
};

const SETTINGS_COLUMNS = `store_open, store_note, qris_payload, qris_merchant_name,
	qris_image_key, admin_wa_number, open_time, close_time, updated_at, updated_by`;

export async function getSettings(db: D1Database): Promise<SettingsRow | null> {
	return db.prepare(`SELECT ${SETTINGS_COLUMNS} FROM app_settings WHERE id = 1`).first<SettingsRow>();
}

/**
 * Simpan pengaturan toko. Kolom opsional hanya disentuh bila benar-benar
 * dikirim, sehingga menutup toko tidak menghapus QRIS / nomor WA yang sudah ada.
 */
export async function updateSettings(
	db: D1Database,
	patch: SettingsPatch,
	actor: string,
	now: string
): Promise<void> {
	const assignments: string[] = ['store_open = ?'];
	const binds: unknown[] = [patch.store_open ? 1 : 0];

	if (patch.store_note !== undefined) {
		assignments.push('store_note = ?');
		binds.push(patch.store_note);
	}
	if (patch.qris_payload !== undefined) {
		assignments.push('qris_payload = ?');
		binds.push(patch.qris_payload);
	}
	if (patch.qris_merchant_name !== undefined) {
		assignments.push('qris_merchant_name = ?');
		binds.push(patch.qris_merchant_name);
	}
	if (patch.admin_wa_number !== undefined) {
		assignments.push('admin_wa_number = ?');
		binds.push(patch.admin_wa_number);
	}
	if (patch.open_time !== undefined) {
		assignments.push('open_time = ?');
		binds.push(patch.open_time);
	}
	if (patch.close_time !== undefined) {
		assignments.push('close_time = ?');
		binds.push(patch.close_time);
	}
	assignments.push('updated_at = ?', 'updated_by = ?');
	binds.push(now, actor);

	await db
		.prepare(`UPDATE app_settings SET ${assignments.join(', ')} WHERE id = 1`)
		.bind(...binds)
		.run();
}

export async function setQrisImageKey(
	db: D1Database,
	key: string | null,
	actor: string,
	now: string
): Promise<void> {
	await db
		.prepare('UPDATE app_settings SET qris_image_key = ?, updated_at = ?, updated_by = ? WHERE id = 1')
		.bind(key, now, actor)
		.run();
}
