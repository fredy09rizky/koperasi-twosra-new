import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useToast } from '../../lib/toast';

/** Tombol salin teks (nominal, ID pesanan, URL verifikasi). */
export function CopyButton({
	value,
	label = 'Salin',
	copiedLabel = 'Disalin',
	size = 'md',
	variant = 'secondary',
	className
}: {
	value: string;
	label?: string;
	copiedLabel?: string;
	size?: 'sm' | 'md';
	variant?: 'primary' | 'secondary' | 'ghost' | 'outline';
	className?: string;
}) {
	const toast = useToast();
	const [copied, setCopied] = useState(false);

	const variants = {
		primary: 'border-transparent bg-primary text-on-primary hover:bg-primary-hover',
		secondary: 'border-border-strong bg-surface text-text hover:bg-surface-muted',
		outline: 'border-primary/60 text-primary-text hover:bg-primary-soft',
		ghost: 'border-transparent text-text-muted hover:bg-surface-muted hover:text-text'
	} as const;

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(value);
			setCopied(true);
			toast.success('Disalin ke papan klip');
			window.setTimeout(() => setCopied(false), 2000);
		} catch {
			toast.error('Gagal menyalin. Salin manual.');
		}
	};

	return (
		<button
			type="button"
			onClick={handleCopy}
			className={cn(
				'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-control border font-medium transition-colors duration-150',
				size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-10 px-3 text-sm',
				variants[variant],
				className
			)}
		>
			{copied ? (
				<Check aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
			) : (
				<Copy aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
			)}
			<span>{copied ? copiedLabel : label}</span>
		</button>
	);
}
