import qrcode from 'qrcode-generator';
import type { RenderQrOptions } from './types';

const DEFAULT_CELL_SIZE = 4;
const DEFAULT_MARGIN = 4;
const DEFAULT_DARK = '#000000';
const DEFAULT_LIGHT = '#ffffff';

/** Escape nilai yang akan ditempel ke atribut SVG agar tidak bisa menyuntik markup. */
function escapeAttribute(value: string): string {
	return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function clampInteger(value: number | undefined, fallback: number, min: number, max: number): number {
	if (value === undefined || !Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, Math.trunc(value)));
}

/**
 * Render teks (payload QRIS) menjadi string SVG mandiri.
 * Hasil berisi `viewBox`, tanpa deklarasi XML, dan bisa langsung ditempel ke DOM.
 */
export function renderQrSvg(text: string, options: RenderQrOptions = {}): string {
	const value = String(text ?? '');
	if (value.trim().length === 0) {
		throw new Error('Teks untuk QR tidak boleh kosong');
	}

	const cellSize = clampInteger(options.cellSize, DEFAULT_CELL_SIZE, 1, 40);
	const margin = clampInteger(options.margin, DEFAULT_MARGIN, 0, 40);
	const dark = escapeAttribute(options.dark?.trim() || DEFAULT_DARK);
	const light = escapeAttribute(options.light?.trim() || DEFAULT_LIGHT);
	const errorCorrectionLevel = options.errorCorrectionLevel ?? 'M';

	const qr = qrcode(0, errorCorrectionLevel);
	qr.addData(value);
	qr.make();

	let svg = qr.createSvgTag({ cellSize, margin, scalable: true });
	svg = svg.replace('<path ', `<path fill="${dark}" `);
	svg = svg.replace('fill="white"', `fill="${light}"`);
	return svg;
}
