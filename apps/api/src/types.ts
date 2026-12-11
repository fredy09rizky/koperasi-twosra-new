/**
 * Tipe environment Worker (binding D1, R2, variabel, dan secret).
 */
export type Bindings = {
	DB: D1Database;
	BUCKET: R2Bucket;
	ASSETS?: Fetcher;

	ENVIRONMENT?: string;
	APP_NAME?: string;
	JWT_SECRET?: string;
	INTERNAL_WEBHOOK_KEY?: string;

	TELEGRAM_BOT_TOKEN?: string;
	TELEGRAM_CHAT_ID?: string;
	TELEGRAM_TOPIC_ORDER?: string;
	TELEGRAM_TOPIC_SECURITY?: string;
	TELEGRAM_TOPIC_ADMIN?: string;

	IMAGE_ALLOWED_DOMAINS?: string;
};

/** Variabel yang di-set middleware per request. */
export type AppVariables = {
	adminUsername: string;
	adminSessionId: string;
	requestId: string;
};

export type AppEnv = {
	Bindings: Bindings;
	Variables: AppVariables;
};
