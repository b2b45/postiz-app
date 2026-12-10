'use client';

// PostiZar mark: royal navy/purple tile with a gold Z.
export const Logo = () => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="60"
      height="60"
      viewBox="0 0 60 60"
      fill="none"
      role="img"
      aria-label="PostiZar"
      className="mt-[8px] min-w-[60px] min-h-[60px]"
    >
      <defs>
        <linearGradient id="postizar-tile" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3B1C8C" />
          <stop offset="1" stopColor="#0B1238" />
        </linearGradient>
      </defs>
      <rect x="5" y="5" width="50" height="50" rx="14" fill="url(#postizar-tile)" stroke="#E2B84A" strokeWidth="2" />
      <path d="M20 19H40L21 41H41" stroke="#E2B84A" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};
