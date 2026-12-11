import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, ShieldCheck, Store, User } from 'lucide-react';
import { loginSchema } from '@koperasi/shared';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Field } from '../../components/ui/Field';
import { IconButton } from '../../components/ui/IconButton';
import { Input } from '../../components/ui/Input';

/** /admin/login — kartu terpusat, error inline, tombol nonaktif saat memproses. */
export function LoginPage() {
	const { session, login, isLoggingIn, notice, clearNotice } = useAuth();
	const navigate = useNavigate();
	const location = useLocation();
	const toast = useToast();
	const from = (location.state as { from?: string } | null)?.from ?? '/admin';

	const [form, setForm] = useState({ username: '', password: '' });
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [serverError, setServerError] = useState<string | null>(null);
	const [showPassword, setShowPassword] = useState(false);
	const usernameRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (session) navigate(from, { replace: true });
	}, [session, from, navigate]);

	useEffect(() => {
		usernameRef.current?.focus();
	}, []);

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setServerError(null);
		const result = loginSchema.safeParse(form);
		if (!result.success) {
			const fieldErrors: Record<string, string> = {};
			for (const issue of result.error.issues) {
				const key = issue.path[0];
				if (typeof key === 'string' && !fieldErrors[key]) fieldErrors[key] = issue.message;
			}
			setErrors(fieldErrors);
			document.getElementById(fieldErrors['username'] ? 'admin-username' : 'admin-password')?.focus();
			return;
		}
		setErrors({});
		try {
			await login(result.data);
			toast.success('Berhasil masuk');
		} catch (error) {
			if (error instanceof ApiError) {
				setServerError(
					error.code === 'RATE_LIMITED'
						? 'Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.'
						: error.message
				);
			} else {
				setServerError('Tidak bisa terhubung ke server. Periksa jaringan.');
			}
			document.getElementById('admin-password')?.focus();
		}
	};

	return (
		<div className="flex min-h-dvh flex-col items-center justify-center bg-bg px-4 py-8">
			<div className="w-full max-w-sm">
				<div className="mb-5 flex flex-col items-center text-center">
					<img
						src="/images/logo-img.png"
						alt="Logo Koperasi TWOSRA"
						width={48}
						height={48}
						className="h-12 w-12 object-contain"
					/>
					<h1 className="mt-3 font-display text-2xl font-bold text-text">Masuk admin</h1>
					<p className="mt-1 text-sm text-text-muted">Kelola pesanan dan produk koperasi.</p>
				</div>

				{notice ? (
					<Alert tone="warning" title="Sesi berakhir" className="mb-3">
						<div className="flex items-start justify-between gap-2">
							<p>{notice}</p>
							<button
								type="button"
								onClick={clearNotice}
								className="shrink-0 text-xs font-medium underline"
							>
								Tutup
							</button>
						</div>
					</Alert>
				) : null}

				<Card padding="lg">
					<form onSubmit={handleSubmit} noValidate className="grid gap-3.5">
						<Field htmlFor="admin-username" label="Username" required error={errors['username']}>
							<div className="relative">
								<User
									aria-hidden="true"
									className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
									strokeWidth={1.75}
								/>
								<Input
									id="admin-username"
									name="username"
									autoComplete="username"
									autoCapitalize="none"
									spellCheck={false}
									className="pl-9"
									value={form.username}
									onChange={(event) =>
										setForm((prev) => ({ ...prev, username: event.target.value }))
									}
								/>
							</div>
						</Field>

						<Field htmlFor="admin-password" label="Password" required error={errors['password']}>
							<div className="relative">
								<Lock
									aria-hidden="true"
									className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
									strokeWidth={1.75}
								/>
								<Input
									id="admin-password"
									name="password"
									autoComplete="current-password"
									type={showPassword ? 'text' : 'password'}
									className="pl-9 pr-11"
									value={form.password}
									onChange={(event) =>
										setForm((prev) => ({ ...prev, password: event.target.value }))
									}
								/>
								<div className="absolute right-0.5 top-1/2 -translate-y-1/2">
									<IconButton
										label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
										variant="ghost"
										size="sm"
										aria-pressed={showPassword}
										onClick={() => setShowPassword((value) => !value)}
									>
										{showPassword ? (
											<EyeOff
												aria-hidden="true"
												className="h-4 w-4"
												strokeWidth={1.75}
											/>
										) : (
											<Eye aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
										)}
									</IconButton>
								</div>
							</div>
						</Field>

						{serverError ? (
							<Alert tone="danger" title="Gagal masuk">
								{serverError}
							</Alert>
						) : null}

						<Button type="submit" block size="lg" loading={isLoggingIn} loadingLabel="Memeriksa">
							Masuk dashboard
						</Button>
					</form>

					<div className="mt-4 flex items-start gap-2 rounded-control bg-surface-muted p-2.5 text-xs text-text-muted">
						<ShieldCheck
							aria-hidden="true"
							className="mt-0.5 h-4 w-4 shrink-0 text-primary-text"
							strokeWidth={1.75}
						/>
						<p>
							Akses terbatas admin. Selalu keluar setelah memakai perangkat bersama. Satu akun
							hanya aktif di satu perangkat.
						</p>
					</div>
				</Card>

				<div className="mt-4 text-center">
					<Link
						to="/"
						className="inline-flex items-center gap-1.5 text-sm font-medium text-text-muted hover:text-text"
					>
						<Store aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
						Kembali ke koperasi
					</Link>
				</div>
			</div>
		</div>
	);
}
