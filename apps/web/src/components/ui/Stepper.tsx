import { Check } from 'lucide-react';
import { cn } from '../../lib/cn';

/** Penanda posisi alur siswa: Keranjang → Data → Bayar → Bukti. */
export function Stepper({ steps, current }: { steps: readonly string[]; current: number }) {
	return (
		<ol className="flex items-center gap-1.5 overflow-x-auto no-scrollbar" aria-label="Langkah pemesanan">
			{steps.map((step, index) => {
				const isDone = index < current;
				const isCurrent = index === current;
				return (
					<li key={step} className="flex flex-none items-center gap-1.5">
						<span
							aria-current={isCurrent ? 'step' : undefined}
							className={cn(
								'inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium',
								isCurrent && 'text-primary-text',
								isDone && 'text-text-muted',
								!isCurrent && !isDone && 'text-text-subtle'
							)}
						>
							<span
								aria-hidden="true"
								className={cn(
									'grid h-5 w-5 place-items-center rounded-full border text-[11px]',
									isDone && 'border-primary bg-primary text-on-primary',
									isCurrent && 'border-primary bg-primary-soft text-primary-text',
									!isDone && !isCurrent && 'border-border-strong text-text-subtle'
								)}
							>
								{isDone ? <Check className="h-3 w-3" strokeWidth={3} /> : index + 1}
							</span>
							{step}
						</span>
						{index < steps.length - 1 ? (
							<span aria-hidden="true" className="h-px w-4 bg-border-strong sm:w-6" />
						) : null}
					</li>
				);
			})}
		</ol>
	);
}
