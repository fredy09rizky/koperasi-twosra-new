import { Link } from 'react-router-dom';
import { HelpCircle, Search } from 'lucide-react';
import { readLastOrderToken } from '../../lib/order-cache';
import { buttonClass } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { TokenForm } from '../../components/student/TokenForm';

/** /lacak — masukkan token pesanan (atau tautan) untuk membuka status. */
export function TrackOrderPage() {
	const lastToken = readLastOrderToken();

	return (
		<div className="container-page py-6 sm:py-9">
			<div className="mx-auto max-w-form">
				<PageHeader
					title="Lacak pesanan"
					description="Lihat status pembayaran dan jadwal pengambilan."
					eyebrow="Status pesanan"
				/>
				<Card padding="lg">
					<TokenForm
						initialValue={lastToken ?? ''}
						hint="Tempel tautan halaman pesanan atau token yang kamu simpan. Token juga tertulis di struk PDF."
					/>
					<div className="mt-4 flex items-start gap-2 rounded-control bg-surface-muted p-3 text-xs text-text-muted">
						<HelpCircle
							aria-hidden="true"
							className="mt-0.5 h-4 w-4 shrink-0"
							strokeWidth={1.75}
						/>
						<p>
							Token dibuat acak dan panjang, berbeda dari ID pesanan (ORD-…). Kalau kamu
							kehilangan token, hubungi admin koperasi dengan menyebutkan nama dan kelas.
						</p>
					</div>
				</Card>

				<div className="mt-4 flex flex-wrap gap-2">
					<Link to="/" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
						<Search aria-hidden="true" className="h-4 w-4" />
						Kembali ke katalog
					</Link>
					<Link to="/admin/login" className={buttonClass({ variant: 'ghost', size: 'sm' })}>
						Masuk admin
					</Link>
				</div>
			</div>
		</div>
	);
}
