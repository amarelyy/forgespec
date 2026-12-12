/** A person's picture, or their initials on a tinted disc when they have not uploaded one. */
export function Avatar({ name, src, size = 32, className = '' }: { name: string; src?: string | null; size?: number; className?: string }) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '?';
  return (
    <span className={`ws-avatar ${className}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {src ? <img src={src} alt="" width={size} height={size} /> : initials}
    </span>
  );
}

const SIDE = 256;
const MAX_FILE = 8 * 1024 * 1024;

/**
 * Turns a picked photo into a small square picture for the profile: cropped to the middle, 256 px, WebP (JPEG where
 * the browser cannot write WebP). Keeps uploads to a few dozen kilobytes whatever the camera produced.
 */
export async function pictureFromFile(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('Choose a PNG, JPEG, WebP or GIF picture.');
  if (file.size > MAX_FILE) throw new Error('That picture is over 8 MB. Choose a smaller one.');
  const bitmap = await createImageBitmap(file);
  const crop = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('This browser cannot resize pictures.');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, SIDE, SIDE);
  bitmap.close();
  const webp = canvas.toDataURL('image/webp', 0.86);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.86);
}
