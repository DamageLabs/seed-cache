interface AcornLogoProps {
  /** Width and height in pixels. */
  size?: number;
}

/**
 * The Seed Cache mark: an acorn. Decorative, so it is hidden from screen
 * readers; the app name beside it carries the meaning. Keep the drawing in
 * step with public/favicon.svg.
 */
export function AcornLogo({ size = 28 }: AcornLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M15 6.5c0-2 .6-3.400 2.300-4.500"
        fill="none"
        stroke="#5f3b1c"
        strokeWidth="2.200"
        strokeLinecap="round"
      />
      <path
        d="M8.200 15.500h15.600c0 6.800-3.300 11.600-7.800 14.500-4.500-2.900-7.800-7.700-7.800-14.500z"
        fill="#d39a45"
      />
      <path
        d="M11.300 17.500c.2 3.400 1.300 6.100 3 8.200"
        fill="none"
        stroke="#f0c987"
        strokeWidth="1.600"
        strokeLinecap="round"
      />
      <path
        d="M5.500 13.800c0-4.500 4.600-7.800 10.500-7.800s10.500 3.300 10.500 7.800c0 1.200-1 2.200-2.200 2.200H7.700c-1.200 0-2.200-1-2.200-2.200z"
        fill="#7a4d26"
      />
      <path
        d="M10.500 9.800l2.200 2.200M15 8.500l2.200 2.200M19.500 9.300l2.200 2.200M8.300 12.600l1.800 1.800M12.800 12.800l1.800 1.800M17.300 12.600l1.800 1.800M21.800 12.800l1.600 1.600"
        fill="none"
        stroke="#5f3b1c"
        strokeWidth="1.100"
        strokeLinecap="round"
      />
    </svg>
  );
}
