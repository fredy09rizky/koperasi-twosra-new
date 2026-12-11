import { formatRupiah, formatWibDateTime } from '@koperasi/shared';
import type { Context } from 'hono';
import type { AppEnv } from '../types';
import { createLogger, errorMessage } from './logger';

export type TelegramTopic = 'Order' | 'Security' | 'Admin';

/** Pengirim notifikasi non-blocking; tidak pernah menggagalkan request utama. */
export type TelegramNotifier = (topic: TelegramTopic, title: string, lines: readonly string[]) => void;

const TELEGRAM_TIMEOUT_MS = 5_000;

type TelegramConfig = {
	token: string;
	chatId: string;
	threads: Record<TelegramTopic, number | null>;
};

function parseThreadId(raw: string | undefined): number | null {
	const value = Number(String(raw ?? '').trim());
	return Number.isInteger(value) && value > 0 ? value : null;
}

function resolveTelegramConfig(env: AppEnv['Bindings']): TelegramConfig | null {
	const token = String(env.TELEGRAM_BOT_TOKEN ?? '').trim();
	const chatId = String(env.TELEGRAM_CHAT_ID ?? '').trim();
	if (!token || !chatId) return null;
	return {
		token,
		chatId,
		threads: {
			Order: parseThreadId(env.TELEGRAM_TOPIC_ORDER),
			Security: parseThreadId(env.TELEGRAM_TOPIC_SECURITY),
			Admin: parseThreadId(env.TELEGRAM_TOPIC_ADMIN)
		}
	};
}

function escapeMarkdown(value: string): string {
	return value
		.replace(/\\/g, '\\\\')
		.replace(/_/g, '\\_')
		.replace(/\*/g, '\\*')
		.replace(/\[/g, '\\[')
		.replace(/\]/g, '\\]')
		.replace(/`/g, '\\`');
}

async function sendTelegramMessage(
	config: TelegramConfig,
	topic: TelegramTopic,
	text: string
): Promise<boolean> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), TELEGRAM_TIMEOUT_MS);
	try {
		const payload: Record<string, unknown> = {
			chat_id: config.chatId,
			text,
			parse_mode: 'Markdown',
			disable_web_page_preview: true
		};
		const threadId = config.threads[topic];
		if (threadId) payload.message_thread_id = threadId;

		const response = await fetch(`https://api.telegram.org/bot${config.token}/sendMessage`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload),
			signal: controller.signal
		});
		return response.ok;
	} finally {
		clearTimeout(timeout);
	}
}

/** Buat notifier yang terikat ke context request (memakai executionCtx.waitUntil). */
export function createTelegramNotifier(c: Context<AppEnv>): TelegramNotifier {
	const config = resolveTelegramConfig(c.env);
	if (!config) return () => undefined;
	const logger = createLogger(c.env);

	return (topic, title, lines) => {
		const body = [
			`*${escapeMarkdown(title)}*`,
			'',
			...lines.map((line) => `- ${escapeMarkdown(line)}`)
		].join('\n');
		const promise = sendTelegramMessage(config, topic, body).then(
			(sent) => {
				if (!sent) logger.warn('Telegram menolak pesan', { topic });
			},
			(error: unknown) => logger.warn('Gagal mengirim Telegram', { topic, error: errorMessage(error) })
		);
		try {
			c.executionCtx.waitUntil(promise);
		} catch {
			// Di luar request (mis. test) tidak ada execution context; biarkan jalan tanpa ditunggu.
			void promise;
		}
	};
}

// ---------------------------------------------------------------------------
// Pembentuk pesan
// ---------------------------------------------------------------------------

type OrderMessageData = {
	id: string;
	customerName: string;
	customerClass: string;
	waNumber?: string;
	pickupDate: string;
	pickupSlotLabel: string;
	items: readonly { name: string; quantity: number; lineTotal: number }[];
	subtotal: number;
	uniqueCode: number;
	totalAmount: number;
	createdAtIso: string;
};

function orderLines(data: OrderMessageData, withWa: boolean): string[] {
	const lines = [`ID: ${data.id}`, `Nama: ${data.customerName} (${data.customerClass})`];
	if (withWa && data.waNumber) lines.push(`WA: ${data.waNumber}`);
	lines.push(`Ambil: ${data.pickupDate} - ${data.pickupSlotLabel}`);
	lines.push(`Item: ${data.items.map((item) => `${item.quantity}x ${item.name}`).join(', ')}`);
	lines.push(`Subtotal: ${formatRupiah(data.subtotal)}`);
	lines.push(`Kode unik: ${formatRupiah(data.uniqueCode)}`);
	lines.push(`Total: ${formatRupiah(data.totalAmount)}`);
	lines.push(`Dibuat: ${formatWibDateTime(data.createdAtIso)} WIB`);
	return lines;
}

export function notifyOrderCreated(notify: TelegramNotifier, data: OrderMessageData): void {
	notify('Order', 'Pesanan baru dibuat', orderLines(data, true));
}

export function notifyProofUploaded(notify: TelegramNotifier, data: OrderMessageData): void {
	notify('Order', 'Bukti pembayaran diunggah', orderLines(data, true));
}

export function notifyPaymentDecision(
	notify: TelegramNotifier,
	action: 'APPROVE' | 'REJECT',
	data: OrderMessageData,
	adminUsername: string,
	detail: { verifiedAmount?: number; reason?: string; note?: string }
): void {
	const lines = orderLines(data, true).concat([`Admin: ${adminUsername}`]);
	if (action === 'APPROVE') {
		lines.push(`Nominal diterima: ${formatRupiah(detail.verifiedAmount ?? data.totalAmount)}`);
	} else {
		lines.push(`Alasan ditolak: ${detail.reason ?? '-'}`);
	}
	if (detail.note) lines.push(`Catatan: ${detail.note}`);
	notify('Order', action === 'APPROVE' ? 'Pembayaran disetujui' : 'Pembayaran ditolak', lines);
}

export function notifyDuplicateProof(
	notify: TelegramNotifier,
	data: { orderId: string; otherOrderId: string; sha256Prefix: string }
): void {
	notify('Security', 'Bukti bayar dipakai ulang antar pesanan', [
		`Pesanan: ${data.orderId}`,
		`Pesanan lain: ${data.otherOrderId}`,
		`Hash bukti: ${data.sha256Prefix}...`
	]);
}

export function notifyAdminEvent(notify: TelegramNotifier, title: string, lines: readonly string[]): void {
	notify('Admin', title, lines);
}
