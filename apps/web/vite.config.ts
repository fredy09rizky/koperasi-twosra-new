import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Build frontend ke `apps/web/dist`, lalu dilayani Worker lewat binding ASSETS.
// Saat `vite dev`, /api diproksikan ke `wrangler dev` di port 8787.
export default defineConfig({
	plugins: [react(), tailwindcss()],
	server: {
		port: 5173,
		strictPort: true,
		proxy: {
			'/api': {
				target: 'http://127.0.0.1:8787',
				changeOrigin: false
			}
		}
	},
	build: {
		outDir: 'dist',
		emptyOutDir: true,
		target: 'es2022',
		cssCodeSplit: true
	}
});
