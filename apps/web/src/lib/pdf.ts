/**
 * Dokumen PDF memakai jsPDF (tanpa CDN):
 * 1. struk bukti pembayaran untuk siswa,
 * 2. laporan transaksi untuk admin.
 * Semua nominal & tanggal diformat lewat `@koperasi/shared` agar konsisten dengan UI.
 */
import type { jsPDF } from 'jspdf';
import { formatRupiah, formatWibDate, formatWibDateTime, todayWib } from '@koperasi/shared';
import type { AdminOrderSummaryDto, StudentOrderDto } from '@koperasi/shared';

const INK = { r: 21, g: 24, b: 15 };
const MUTED = { r: 93, g: 99, b: 85 };
const PRIMARY = { r: 46, g: 107, b: 58 };
const SUCCESS = { r: 27, g: 122, b: 75 };
const BORDER = { r: 228, g: 227, b: 216 };

function setTextColor(doc: jsPDF, color: { r: number; g: number; b: number }): void {
	doc.setTextColor(color.r, color.g, color.b);
}

function setDrawColor(doc: jsPDF, color: { r: number; g: number; b: number }): void {
	doc.setDrawColor(color.r, color.g, color.b);
}

/** Garis perforasi struk (putus-putus) — elemen signature yang sama dengan UI. */
function perforationLine(doc: jsPDF, y: number, x1: number, x2: number): void {
	setDrawColor(doc, BORDER);
	doc.setLineWidth(0.3);
	doc.setLineDashPattern([1.4, 1.4], 0);
	doc.line(x1, y, x2, y);
	doc.setLineDashPattern([], 0);
}

function receiptFileName(orderId: string): string {
	return `Bukti_Pembayaran-${orderId}.pdf`;
}

function drawReceiptHeader(doc: jsPDF, width: number): number {
	setTextColor(doc, PRIMARY);
	doc.setFont('helvetica', 'bold');
	doc.setFontSize(17);
	doc.text('KOPERASI TWOSRA', 18, 22);

	setTextColor(doc, MUTED);
	doc.setFont('helvetica', 'normal');
	doc.setFontSize(9);
	doc.text('Bukti Pembayaran · Unit Koperasi Sekolah', 18, 28);
	doc.text('Pesanan online, ambil di jam istirahat', 18, 33);

	// Stempel LUNAS
	doc.setDrawColor(SUCCESS.r, SUCCESS.g, SUCCESS.b);
	doc.setLineWidth(0.6);
	doc.roundedRect(width - 52, 15, 34, 12, 2, 2, 'S');
	setTextColor(doc, SUCCESS);
	doc.setFont('helvetica', 'bold');
	doc.setFontSize(12);
	doc.text('LUNAS', width - 35, 23, { align: 'center' });

	return 42;
}

function drawMetaRow(doc: jsPDF, label: string, value: string, y: number, metaWidth: number): number {
	doc.setFont('courier', 'bold');
	doc.setFontSize(7.5);
	setTextColor(doc, MUTED);
	doc.text(label.toUpperCase(), 18, y);

	doc.setFont('helvetica', 'normal');
	doc.setFontSize(10);
	setTextColor(doc, INK);
	doc.text(value, 18 + metaWidth, y);
	return y + 6;
}

function drawTotals(doc: jsPDF, order: StudentOrderDto, startY: number): number {
	let y = startY + 2;
	perforationLine(doc, y, 18, 192);
	y += 7;

	const rows: { label: string; value: string; bold?: boolean }[] = [
		{ label: 'Subtotal', value: formatRupiah(order.subtotal) },
		{ label: 'Kode unik', value: formatRupiah(order.unique_code) },
		{ label: 'Total dibayar', value: formatRupiah(order.total_amount), bold: true }
	];

	for (const row of rows) {
		doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
		doc.setFontSize(row.bold ? 11 : 9.5);
		setTextColor(doc, row.bold ? INK : MUTED);
		doc.text(row.label, 130, y);
		setTextColor(doc, INK);
		doc.text(row.value, 192, y, { align: 'right' });
		y += row.bold ? 7 : 5.5;
	}
	return y;
}

/** Unduh struk bukti pembayaran (A4, satu halaman bila barang sedikit). */
export async function downloadOrderReceipt(
	order: StudentOrderDto,
	verificationUrl: string | null
): Promise<void> {
	const { jsPDF: JsPdf } = await import('jspdf');
	const doc = new JsPdf({ orientation: 'portrait', unit: 'mm', format: 'a4' });
	const width = doc.internal.pageSize.getWidth();

	let y = drawReceiptHeader(doc, width);
	y = drawMetaRow(doc, 'ID Pesanan', order.id, y, 32);
	y = drawMetaRow(doc, 'Dibuat', formatWibDateTime(order.created_at), y, 32);
	y = drawMetaRow(doc, 'Pemesan', `${order.customer_name} · ${order.customer_class}`, y, 32);
	y = drawMetaRow(
		doc,
		'Ambil',
		`${formatWibDate(order.pickup_date)} · ${order.pickup_slot_label} (${order.pickup_slot_time})`,
		y,
		32
	);
	y = drawMetaRow(
		doc,
		'Dibayar',
		order.paid_at ? formatWibDateTime(order.paid_at) : 'Menunggu verifikasi admin',
		y,
		32
	);

	perforationLine(doc, y + 3, 18, 192);

	// Header tabel barang lalu daftar item.
	doc.setFont('helvetica', 'bold');
	doc.setFontSize(9);
	setTextColor(doc, MUTED);
	const headerY = y + 12;
	doc.text('BARANG', 18, headerY);
	doc.text('QTY', 132, headerY, { align: 'right' });
	doc.text('HARGA', 158, headerY, { align: 'right' });
	doc.text('JUMLAH', 192, headerY, { align: 'right' });
	perforationLine(doc, headerY + 2.5, 18, 192);

	let itemY = headerY + 8;
	for (const item of order.items) {
		if (itemY > 250) {
			doc.addPage();
			itemY = 24;
		}
		doc.setFont('helvetica', 'normal');
		doc.setFontSize(9.5);
		setTextColor(doc, INK);
		const name = doc.splitTextToSize(item.product_name, 95) as string[];
		doc.text(name, 18, itemY);
		doc.text(String(item.quantity), 132, itemY, { align: 'right' });
		doc.text(formatRupiah(item.unit_price), 158, itemY, { align: 'right' });
		doc.text(formatRupiah(item.line_total), 192, itemY, { align: 'right' });
		itemY += Math.max(name.length * 4.6, 5) + 3;
	}

	y = drawTotals(doc, order, itemY);

	if (y > 235) {
		doc.addPage();
		y = 24;
	}

	perforationLine(doc, y + 2, 18, 192);
	y += 9;

	doc.setFont('courier', 'bold');
	doc.setFontSize(7.5);
	setTextColor(doc, MUTED);
	doc.text('VERIFIKASI PUBLIK', 18, y);
	y += 5;
	doc.setFont('helvetica', 'normal');
	doc.setFontSize(9);
	setTextColor(doc, INK);
	const verificationText = verificationUrl ?? 'Belum tersedia — hubungi admin koperasi';
	const lines = doc.splitTextToSize(verificationText, 170) as string[];
	doc.text(lines, 18, y);
	y += lines.length * 4.6 + 3;

	if (order.pickup_status === 'SUDAH_DIAMBIL' && order.picked_up_at) {
		doc.setFont('helvetica', 'bold');
		doc.setFontSize(9.5);
		setTextColor(doc, SUCCESS);
		doc.text(`Sudah diambil ${formatWibDateTime(order.picked_up_at)}`, 18, y);
		y += 6;
	}

	doc.setFont('helvetica', 'normal');
	doc.setFontSize(8.5);
	setTextColor(doc, MUTED);
	doc.text('Tunjukkan bukti ini saat mengambil pesanan.', 18, Math.max(y, 268));
	doc.text(`Dicetak ${formatWibDateTime(new Date().toISOString())} WIB`, 192, Math.max(y, 268), {
		align: 'right'
	});

	doc.save(receiptFileName(order.id));
}

/** Unduh laporan transaksi admin (landscape A4) untuk rentang tanggal tertentu. */
export async function downloadAdminReportPdf(
	orders: AdminOrderSummaryDto[],
	range: { from: string; to: string }
): Promise<void> {
	const { jsPDF: JsPdf } = await import('jspdf');
	const doc = new JsPdf({ orientation: 'landscape', unit: 'mm', format: 'a4' });
	const width = doc.internal.pageSize.getWidth();
	const margin = 12;
	let y = 18;

	doc.setFont('helvetica', 'bold');
	doc.setFontSize(15);
	setTextColor(doc, PRIMARY);
	doc.text('LAPORAN TRANSAKSI KOPERASI TWOSRA', margin, y);
	y += 6;
	doc.setFont('helvetica', 'normal');
	doc.setFontSize(9);
	setTextColor(doc, MUTED);
	doc.text(
		`Periode ${formatWibDate(range.from)} – ${formatWibDate(range.to)} · hanya pesanan DIBAYAR · waktu WIB`,
		margin,
		y
	);
	y += 4;
	const total = orders.reduce((sum, order) => sum + order.total_amount, 0);
	doc.text(`${orders.length} transaksi · total ${formatRupiah(total)}`, margin, y);
	y += 6;

	const columns = [
		{ label: 'Waktu', width: 26 },
		{ label: 'ID Pesanan', width: 34 },
		{ label: 'Pemesan', width: 32 },
		{ label: 'Kelas', width: 18 },
		{ label: 'Ambil', width: 34 },
		{ label: 'Status', width: 24 },
		{ label: 'Total', width: 26 }
	] as const;

	const drawHeader = (top: number) => {
		doc.setFillColor(BORDER.r, BORDER.g, BORDER.b);
		doc.rect(margin, top, width - margin * 2, 7, 'F');
		doc.setFont('helvetica', 'bold');
		doc.setFontSize(8);
		setTextColor(doc, INK);
		let x = margin + 2;
		for (const column of columns) {
			if (column.label === 'Total')
				doc.text(column.label, x + column.width - 4, top + 4.6, { align: 'right' });
			else doc.text(column.label, x, top + 4.6);
			x += column.width;
		}
		return top + 7;
	};

	y = drawHeader(y);

	for (const order of orders) {
		if (y > 195) {
			doc.addPage();
			y = 20;
			y = drawHeader(y);
		}
		doc.setFont('helvetica', 'normal');
		doc.setFontSize(8);
		setTextColor(doc, INK);
		const rowValues = [
			formatWibDateTime(order.created_at),
			order.id,
			order.customer_name,
			order.customer_class,
			`${formatWibDate(order.pickup_date)} ${order.pickup_slot_label}`,
			order.pickup_status === 'SUDAH_DIAMBIL' ? 'Diambil' : 'Belum',
			formatRupiah(order.total_amount)
		];
		let x = margin + 2;
		rowValues.forEach((value, index) => {
			const column = columns[index];
			const maxWidth = (column?.width ?? 26) - 4;
			const clipped = doc.splitTextToSize(String(value), maxWidth) as string[];
			if (columns[index]?.label === 'Total') {
				doc.text(clipped[0] ?? '', x + (column?.width ?? 26) - 4, y + 4, { align: 'right' });
			} else {
				doc.text(clipped[0] ?? '', x, y + 4);
			}
			x += column?.width ?? 26;
		});
		setDrawColor(doc, BORDER);
		doc.setLineWidth(0.2);
		doc.line(margin, y + 6, width - margin, y + 6);
		y += 7.5;
	}

	doc.setFont('helvetica', 'italic');
	doc.setFontSize(7.5);
	setTextColor(doc, MUTED);
	doc.text(
		'Semua nominal dalam Rupiah. Hanya pesanan berstatus DIBAYAR yang dihitung.',
		margin,
		Math.min(y + 6, 202)
	);
	doc.save(`Laporan_Transaksi_Koperasi_TWOSRA_${todayWib()}.pdf`);
}
