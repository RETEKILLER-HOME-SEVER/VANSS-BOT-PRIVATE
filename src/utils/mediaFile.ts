import type { MediaInputPayload } from '../types/studio';

export interface ClientMediaFile extends MediaInputPayload {
  previewUrl: string;
  sizeBytes: number;
}

export async function readFileToMediaPayload(
  file: File,
  kind: 'image' | 'video',
): Promise<ClientMediaFile> {
  const maxMb = kind === 'video' ? 45 : 18;
  if (file.size > maxMb * 1024 * 1024) {
    throw new Error(
      `Ukuran file terlalu besar (${(file.size / (1024 * 1024)).toFixed(1)} MB). Batas maksimal ${kind === 'video' ? '45 MB' : '18 MB'}.`,
    );
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Gagal membaca file media.'));
        return;
      }
      const data = result.slice(commaIdx + 1);
      const mimeType =
        file.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg');
      resolve({
        data,
        mimeType,
        name: file.name,
        previewUrl: result,
        sizeBytes: file.size,
      });
    };
    reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat.'));
    reader.readAsDataURL(file);
  });
}

export function dataUrlToMediaPayload(
  dataUrl: string,
  mimeType: string,
  name: string,
): ClientMediaFile {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx === -1 ? dataUrl : dataUrl.slice(commaIdx + 1);
  return {
    data: base64,
    mimeType,
    name,
    previewUrl: dataUrl,
    sizeBytes: Math.round((base64.length * 3) / 4),
  };
}

export function triggerDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
