import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { CircleAlert, RotateCcw } from 'lucide-react';
import { Button } from './ui/Button';

type Props = { children: ReactNode };
type State = { hasError: boolean };

/**
 * Error boundary global: menangkap error render dan menampilkan layar pemulihan,
 * bukan halaman putih. Detail error dicatat ke console untuk diagnosis.
 */
export class ErrorBoundary extends Component<Props, State> {
	override state: State = { hasError: false };

	static getDerivedStateFromError(): State {
		return { hasError: true };
	}

	override componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error('[frontend] error render:', error, info.componentStack);
	}

	override render() {
		if (!this.state.hasError) return this.props.children;

		return (
			<div className="flex min-h-dvh items-center justify-center bg-bg px-4 py-10">
				<div className="w-full max-w-md rounded-card border border-border bg-surface p-6 text-center">
					<span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-danger-soft text-danger">
						<CircleAlert aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
					</span>
					<h1 className="mt-3 font-display text-xl font-bold text-text">Terjadi gangguan</h1>
					<p className="mt-1 text-sm text-text-muted">
						Halaman gagal ditampilkan. Muat ulang dulu; kalau masih gagal, hubungi admin koperasi.
					</p>
					<Button
						className="mt-4"
						onClick={() => window.location.reload()}
						icon={<RotateCcw aria-hidden="true" className="h-4 w-4" />}
					>
						Muat ulang halaman
					</Button>
				</div>
			</div>
		);
	}
}
