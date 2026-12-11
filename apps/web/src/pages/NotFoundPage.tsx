import { Link } from 'react-router-dom';
import { ArrowLeft, Compass, Search } from 'lucide-react';
import { buttonClass } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { TokenForm } from '../components/student/TokenForm';

/** Halaman 404 konsisten dengan layout: satu kalimat, dua aksi jelas. */
export function NotFoundPage() {
	return (
		<div className="container-page py-10 sm:py-16">
			<div className="mx-auto max-w-xl">
				<EmptyState
					icon={<Compass aria-hidden="true" className="h-5 w-5" strokeWidth={1.5} />}
					title="Halaman tidak ditemukan"
					description="Tautannya mungkin salah atau halaman sudah dipindahkan."
					action={
						<>
							<Link to="/" className={buttonClass({ variant: 'primary' })}>
								<ArrowLeft aria-hidden="true" className="h-4 w-4" />
								Ke katalog
							</Link>
							<Link to="/lacak" className={buttonClass({ variant: 'secondary' })}>
								<Search aria-hidden="true" className="h-4 w-4" />
								Lacak pesanan
							</Link>
						</>
					}
				/>
				<div className="mt-6 rounded-card border border-border bg-surface p-4">
					<p className="mb-2 text-sm font-medium text-text">Punya token pesanan?</p>
					<TokenForm submitLabel="Buka pesanan" />
				</div>
			</div>
		</div>
	);
}
