import { useEffect, useState } from 'react';
import { productImageSrc } from '../../lib/image';

type ProductImageProps = {
	src: string;
	alt: string;
	width: number;
	height: number;
	className?: string;
	loading?: 'eager' | 'lazy';
};

/**
 * Gambar produk: URL eksternal dimuat lewat `/api/image-optimize`, dengan fallback
 * ke URL asli bila optimizer menolak (mis. domain lama tidak lagi di allowlist).
 */
export function ProductImage({ src, alt, width, height, className, loading = 'lazy' }: ProductImageProps) {
	const optimized = productImageSrc(src, width, height) ?? src;
	const [current, setCurrent] = useState(optimized);

	useEffect(() => {
		setCurrent(optimized);
	}, [optimized]);

	return (
		<img
			src={current}
			alt={alt}
			width={width}
			height={height}
			loading={loading}
			decoding="async"
			className={className}
			onError={() => {
				// Cegah loop: fallback hanya sekali ke URL asli.
				if (current !== src) setCurrent(src);
			}}
		/>
	);
}
