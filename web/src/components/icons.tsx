/** Line icons on a 24 by 24 grid. */
const icon =
  (path: string) =>
  ({ size = 18 }: { size?: number }) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );

export const PersonIcon = icon(
  'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 10c0-4 3.500-6.500 8-6.500s8 2.500 8 6.500',
);
export const ChairIcon = icon(
  'M6 11V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5M4 11.500a2 2 0 0 1 4 0V14h8v-2.500a2 2 0 0 1 4 0V18H4zM7 18v2M17 18v2',
);
export const HouseIcon = icon('m3 11 9-7 9 7M6 9v11h12V9M10 20v-6h4v6');
export const GemIcon = icon('M7 4h10l4 5-9 11L3 9zM3 9h18M9 9l3 11 3-11');
export const TilesIcon = icon('M4 4h16v16H4zM4 10h16M4 15h16M10 4v6M15 10v5M9 15v5');
export const PictureIcon = icon('M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.500 9.500h.01');
export const SquareIcon = icon('M5 5h14v14H5z');
export const ArrowUpIcon = icon('M12 19V5m-6 6 6-6 6 6');
export const PlusIcon = icon('M12 5v14M5 12h14');
export const CloseIcon = icon('m6 6 12 12M18 6 6 18');
export const StarIcon = icon(
  'm12 4 2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.7-5 2.7 1.1-5.5L4 9.700l5.600-.7z',
);
export const SearchIcon = icon('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4');
export const GridIcon = icon('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z');
export const LineupIcon = icon('M3 20h18M6 20v-6h4v6M14 20V5h4v15');
export const DownloadIcon = icon('M12 4v11m-5-4 5 5 5-5M5 20h14');
export const CubeIcon = icon(
  'm12 3 8 4.500v9L12 21l-8-4.500v-9zm0 9 8-4.500M12 12v9M12 12 4 7.500',
);
export const SettingsIcon = icon(
  'M4 7h9m4 0h3M4 17h3m4 0h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Zm-6 10a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z',
);
export const SparkIcon = icon('M12 3v5m0 8v5M3 12h5m8 0h5');
export const TrashIcon = icon('M5 7h14M10 7V4h4v3m-7 0 1 13h8l1-13');
export const RotateIcon = icon('M20 12a8 8 0 1 1-2.500-5.800M20 3v4h-4');
export const BackIcon = icon('m14 6-6 6 6 6');
export const FolderIcon = icon('M3 6h6l2 2h10v11H3z');
export const CheckIcon = icon('m5 12.500 4.500 4.500L19 7.500');
