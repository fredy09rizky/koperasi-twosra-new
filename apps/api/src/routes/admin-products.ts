import { Hono } from 'hono';
import { LIMITS, productInputSchema, toFieldErrors } from '@koperasi/shared';
import type { AppEnv } from '../types';
import { fail, ok, readJson } from '../lib/http';
import {
	createProductService,
	deleteProductService,
	getAdminProducts,
	updateProductService,
	uploadProductImage
} from '../services/products';
import { formValue, parsePositiveInt, readFormData, rejectOversizedUpload, respondFailure } from './helpers';

const adminProductRoutes = new Hono<AppEnv>();

adminProductRoutes.get('/', async (c) => {
	const products = await getAdminProducts(c.env.DB);
	return ok(c, { products });
});

adminProductRoutes.post('/', async (c) => {
	const parsed = productInputSchema.safeParse(await readJson(c));
	if (!parsed.success) {
		return fail(c, 422, 'VALIDATION_ERROR', 'Data produk tidak valid.', toFieldErrors(parsed.error));
	}
	const result = await createProductService(c.env.DB, parsed.data);
	if (!result.ok) return respondFailure(c, result);
	return ok(c, { product: result.data }, 201);
});

adminProductRoutes.post('/image', async (c) => {
	const tooLarge = rejectOversizedUpload(c, LIMITS.PRODUCT_IMAGE_MAX_BYTES);
	if (tooLarge) return tooLarge;
	const form = await readFormData(c);
	if (!form) return fail(c, 422, 'VALIDATION_ERROR', 'Unggah gambar dengan field "image".');
	const result = await uploadProductImage(c.env.BUCKET, formValue(form, 'image'));
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

adminProductRoutes.put('/:id', async (c) => {
	const id = parsePositiveInt(c.req.param('id'));
	if (id === null) return fail(c, 404, 'NOT_FOUND', 'Produk tidak ditemukan.');

	const parsed = productInputSchema.safeParse(await readJson(c));
	if (!parsed.success) {
		return fail(c, 422, 'VALIDATION_ERROR', 'Data produk tidak valid.', toFieldErrors(parsed.error));
	}
	const result = await updateProductService(c.env.DB, id, parsed.data);
	if (!result.ok) return respondFailure(c, result);
	return ok(c, { product: result.data });
});

adminProductRoutes.delete('/:id', async (c) => {
	const id = parsePositiveInt(c.req.param('id'));
	if (id === null) return fail(c, 404, 'NOT_FOUND', 'Produk tidak ditemukan.');
	const result = await deleteProductService(c.env.DB, id);
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

export default adminProductRoutes;
