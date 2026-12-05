// Prepares a photo for reading with the AI: at most 2000 px on its longest side,
// as JPEG, returned as base64 (without the "data:" prefix). Replaces the helper
// the AppDeploy version used.

export interface PreparedImage {
    data: string;
    mimeType: string;
}

const MAX_SIDE = 2000;
const KEEP_AS_IS_BYTES = 1.2 * 1024 * 1024;

function readAsBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const url = String(reader.result || '');
            resolve(url.slice(url.indexOf(',') + 1));
        };
        reader.onerror = () => reject(new Error('The photo could not be read.'));
        reader.readAsDataURL(blob);
    });
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('The photo could not be opened. Use a JPG or PNG photo.'));
        };
        img.src = url;
    });
}

export async function resizeIfNeeded(file: Blob): Promise<PreparedImage> {
    const type = file.type || 'image/jpeg';
    const img = await loadImage(file);
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    if (longest <= MAX_SIDE && file.size <= KEEP_AS_IS_BYTES && /^image\/(jpeg|png|webp)$/.test(type)) {
        return { data: await readAsBase64(file), mimeType: type };
    }
    const scale = Math.min(1, MAX_SIDE / longest);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The photo could not be prepared.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', 0.85);
    return { data: url.slice(url.indexOf(',') + 1), mimeType: 'image/jpeg' };
}
