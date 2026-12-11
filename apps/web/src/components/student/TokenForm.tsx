import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Input } from '../ui/Input';

/** Ambil token dari token mentah atau tautan yang ditempel pengguna. */
export function extractToken(input: string): string {
	const trimmed = input.trim();
	if (!trimmed) return '';
	if (/^https?:\/\//i.test(trimmed) || trimmed.includes('/')) {
		const parts = trimmed.split('?')[0]?.split('#')[0]?.split('/').filter(Boolean) ?? [];
		return parts[parts.length - 1] ?? '';
	}
	return trimmed;
}

/** Form token pesanan; dipakai /lacak dan state token tidak ditemukan. */
export function TokenForm({
	initialValue = '',
	label = 'Token pesanan',
	hint,
	submitLabel = 'Lacak pesanan',
	onSubmit
}: {
	initialValue?: string;
	label?: string;
	hint?: string;
	submitLabel?: string;
	onSubmit?: (token: string) => void;
}) {
	const navigate = useNavigate();
	const [value, setValue] = useState(initialValue);
	const [error, setError] = useState<string | null>(null);

	const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const token = extractToken(value);
		if (!token) {
			setError('Tempel token atau tautan pesanan dulu.');
			document.getElementById('token-pesanan')?.focus();
			return;
		}
		setError(null);
		if (onSubmit) onSubmit(token);
		else navigate(`/pesanan/${encodeURIComponent(token)}`);
	};

	return (
		<form onSubmit={handleSubmit} noValidate className="grid gap-3">
			<Field htmlFor="token-pesanan" label={label} error={error ?? undefined} hint={hint}>
				<Input
					id="token-pesanan"
					name="token"
					autoComplete="off"
					autoCapitalize="none"
					spellCheck={false}
					placeholder="Tempel token atau tautan pesanan"
					value={value}
					onChange={(event) => {
						setValue(event.target.value);
						if (error) setError(null);
					}}
				/>
			</Field>
			<Button type="submit" icon={<Search aria-hidden="true" className="h-4 w-4" />} block>
				{submitLabel}
			</Button>
		</form>
	);
}
