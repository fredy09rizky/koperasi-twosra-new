/**
 * Suara umpan balik (sukses / gagal) dengan tombol bisu yang disimpan di localStorage.
 * Suara tidak pernah menggagalkan alur bila browser memblokir autoplay.
 */
import { readString, removeKey, storageKeys, writeString } from './storage';

export type SoundKind = 'success' | 'failed';

export function isSoundMuted(): boolean {
	return readString(storageKeys.soundMuted) === '1';
}

export function setSoundMuted(muted: boolean): void {
	if (muted) {
		writeString(storageKeys.soundMuted, '1');
	} else {
		removeKey(storageKeys.soundMuted);
	}
}

/** Putar suara sekali; abaikan bila bisu atau file tidak tersedia. */
export function playSound(kind: SoundKind): void {
	if (isSoundMuted()) return;
	try {
		const audio = new Audio(`/sounds/${kind}.mp3`);
		audio.volume = kind === 'success' ? 0.9 : 0.55;
		void audio.play().catch(() => {
			/* autoplay diblokir — tidak apa-apa */
		});
	} catch {
		/* Audio API tidak tersedia */
	}
}
