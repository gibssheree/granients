import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

export const ArrowRight = (p: P) => (
  <svg {...base} {...p}>
    <path d="M3 8h10M9 4l4 4-4 4" />
  </svg>
);

export const ArrowLeft = (p: P) => (
  <svg {...base} {...p}>
    <path d="M13 8H3M7 4 3 8l4 4" />
  </svg>
);

export const ArrowUpRight = (p: P) => (
  <svg {...base} {...p}>
    <path d="M5 11 11 5M6 5h5v5" />
  </svg>
);

export const Copy = (p: P) => (
  <svg {...base} {...p}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.6" />
    <path d="M10.5 3.2A1.6 1.6 0 0 0 9 2.5H4.1A1.6 1.6 0 0 0 2.5 4.1V9a1.6 1.6 0 0 0 .7 1.5" />
  </svg>
);

export const Check = (p: P) => (
  <svg {...base} {...p}>
    <path d="m3 8.5 3 3 7-7" />
  </svg>
);

export const Pause = (p: P) => (
  <svg {...base} {...p}>
    <path d="M5.5 3.5v9M10.5 3.5v9" />
  </svg>
);

export const Play = (p: P) => (
  <svg {...base} {...p}>
    <path d="M5 3.3v9.4L12.5 8z" fill="currentColor" stroke="none" />
  </svg>
);

export const Search = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="m10.5 10.5 3 3" />
  </svg>
);

export const Plus = (p: P) => (
  <svg {...base} {...p}>
    <path d="M8 3v10M3 8h10" />
  </svg>
);

export const Close = (p: P) => (
  <svg {...base} {...p}>
    <path d="m4 4 8 8M12 4l-8 8" />
  </svg>
);

export const Shuffle = (p: P) => (
  <svg {...base} {...p}>
    <path d="M2.5 4.5h2.2c1.3 0 2.3.6 3 1.7l1.6 2.6c.7 1.1 1.7 1.7 3 1.7h1.2M11.5 8.5l2 2-2 2M2.5 10.5h2.2c.9 0 1.7-.3 2.3-.9M9 6.4c.6-.6 1.4-.9 2.3-.9h1.2M11.5 3.5l2 2-2 2" />
  </svg>
);

export const Download = (p: P) => (
  <svg {...base} {...p}>
    <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
  </svg>
);

export const Chevron = (p: P) => (
  <svg {...base} {...p}>
    <path d="m4 6 4 4 4-4" />
  </svg>
);
