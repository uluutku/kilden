/** Pictures the user drops, pastes or picks. */
import { type DragEvent, useState } from 'react';

export const PICTURE_TYPES = 'image/png,image/jpeg,image/webp';
const MAX_BYTES = 20_000_000;

export const isUsablePicture = (file: File): boolean =>
  PICTURE_TYPES.split(',').includes(file.type) && file.size < MAX_BYTES;

export function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Makes an element accept dropped files. */
export function useFileDrop(onFiles: (files: File[]) => void) {
  const [isDropping, setDropping] = useState(false);
  const handlers = {
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
      setDropping(true);
    },
    onDragLeave: (event: DragEvent) => {
      if (event.currentTarget === event.target) setDropping(false);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setDropping(false);
      onFiles([...event.dataTransfer.files]);
    },
  };
  return { isDropping, handlers };
}
