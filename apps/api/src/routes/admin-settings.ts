import { Hono } from 'hono';
import { LIMITS, qrisValidateSchema, settingsUpdateSchema, toFieldErrors } from '@koperasi/shared';
import type { AppEnv } from '../types';
import { fail, getClientIp, ok, readJson } from '../lib/http';
import { createTelegramNotifier } from '../lib/telegram';
import {
	getAdminSettings,
	removeQrisImage,
	saveSettings,
	uploadQrisImage,
	validateQrisPayload
} from '../services/settings';
import { formValue, readFormData, rejectOversizedUpload, respondFailure } from './helpers';

const adminSettingsRoutes = new Hono<AppEnv>();

adminSettingsRoutes.get('/', async (c) => {
	const result = await getAdminSettings(c.env.DB);
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

adminSettingsRoutes.put('/', async (c) => {
	const parsed = settingsUpdateSchema.safeParse(await readJson(c));
	if (!parsed.success) {
		return fail(c, 422, 'VALIDATION_ERROR', 'Data pengaturan tidak valid.', toFieldErrors(parsed.error));
	}
	const result = await saveSettings({
		db: c.env.DB,
		input: parsed.data,
		actor: c.get('adminUsername'),
		ip: getClientIp(c),
		notify: createTelegramNotifier(c)
	});
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

adminSettingsRoutes.post('/qris-image', async (c) => {
	const tooLarge = rejectOversizedUpload(c, LIMITS.QRIS_IMAGE_MAX_BYTES);
	if (tooLarge) return tooLarge;
	const form = await readFormData(c);
	if (!form) return fail(c, 422, 'VALIDATION_ERROR', 'Unggah gambar dengan field "image".');
	const result = await uploadQrisImage({
		db: c.env.DB,
		bucket: c.env.BUCKET,
		file: formValue(form, 'image'),
		actor: c.get('adminUsername')
	});
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

adminSettingsRoutes.delete('/qris-image', async (c) => {
	const result = await removeQrisImage({
		db: c.env.DB,
		bucket: c.env.BUCKET,
		actor: c.get('adminUsername')
	});
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

adminSettingsRoutes.post('/validate-qris', async (c) => {
	const parsed = qrisValidateSchema.safeParse(await readJson(c));
	if (!parsed.success) {
		return fail(c, 422, 'VALIDATION_ERROR', 'String QRIS tidak valid.', toFieldErrors(parsed.error));
	}
	return ok(c, validateQrisPayload(parsed.data.payload));
});

export default adminSettingsRoutes;
