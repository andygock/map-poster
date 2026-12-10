// Standalone SVG images cannot fetch sibling font or image files. Keep one
// encoded copy of each local asset across lettering masks and repeat exports.
const encoded = new Map<string, Promise<string>>();

export function assetDataUrl(url: string) {
  const cached = encoded.get(url);
  if (cached) return cached;
  const pending = fetch(url)
    .then(async (response) => {
      if (!response.ok) throw new Error(`Could not load ${url}`);
      const blob = await response.blob();
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    })
    .catch((error) => {
      encoded.delete(url);
      throw error;
    });
  encoded.set(url, pending);
  return pending;
}
