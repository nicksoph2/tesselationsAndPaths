// Image loading lives in the UI layer (DOM/canvas APIs); the result is a pure
// RGBA buffer the core's bitmap driver can sample. See ARCHITECTURE.md §8.

export type LoadedImage = {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
};

export const loadImageFile = async (file: File): Promise<LoadedImage> => {
  const bmp = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx2d = canvas.getContext("2d")!;
  ctx2d.drawImage(bmp, 0, 0);
  const data = ctx2d.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  return { pixels: data.data, width: data.width, height: data.height };
};
