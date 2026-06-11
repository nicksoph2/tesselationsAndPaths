// Image loading lives in the UI layer (DOM/canvas APIs); the result is a pure
// RGBA buffer the core's bitmap driver can sample. See ARCHITECTURE.md §8.
// Images are carried as DATA URLs so the same string works as the on-screen
// underlay href, embeds directly in SVG exports, and serializes into scene
// saves (§9).

export type LoadedImage = {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
};

const decode = async (source: Blob): Promise<LoadedImage> => {
  const bmp = await createImageBitmap(source);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx2d = canvas.getContext("2d")!;
  ctx2d.drawImage(bmp, 0, 0);
  const data = ctx2d.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  return { pixels: data.data, width: data.width, height: data.height };
};

export const loadImageFile = async (
  file: File,
): Promise<{ image: LoadedImage; dataUrl: string }> => {
  const image = await decode(file);
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  return { image, dataUrl };
};

// Restore a saved scene's embedded guide image.
export const imageFromDataUrl = async (dataUrl: string): Promise<LoadedImage> => {
  const blob = await (await fetch(dataUrl)).blob();
  return decode(blob);
};
