import type { RefObject } from 'react';
import { PICTURE_TYPES } from '../lib/picture-input.ts';

interface Props {
  input: RefObject<HTMLInputElement | null>;
  onFiles: (files: File[]) => void;
  allowsMany?: boolean;
}

/** The hidden file input behind an "Add image" button. */
export const PictureInput = ({ input, onFiles, allowsMany }: Props) => (
  <input
    ref={input}
    type="file"
    accept={PICTURE_TYPES}
    multiple={allowsMany}
    hidden
    onChange={event => {
      onFiles([...(event.target.files ?? [])]);
      // Picking the same file again has to count as a change.
      event.target.value = '';
    }}
  />
);
