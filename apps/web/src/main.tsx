import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// Font self-hosted subset Latin (tanpa CDN) — CSP ketat.
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/index.css';

import { App } from './App';
import { initTheme } from './lib/theme';

// Terapkan tema sebelum render agar tidak ada kedip terang/gelap.
initTheme();

const container = document.getElementById('root');
if (!container) throw new Error('Elemen #root tidak ditemukan');

createRoot(container).render(
	<StrictMode>
		<App />
	</StrictMode>
);
