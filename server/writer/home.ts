import os from 'node:os';

/** Lets settings use "~/folder" for the user's home folder. */
export const expandHome = (file: string): string => file.replace(/^~(?=[\\/])/, os.homedir());
