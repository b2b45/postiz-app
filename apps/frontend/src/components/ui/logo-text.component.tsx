import React from 'react';

// PostiZar word mark: gold-edged tile plus the name, "Zar" in gold.
export const LogoTextComponent = () => {
  return (
    <svg
      width="150"
      height="36"
      viewBox="0 0 150 36"
      fill="none"
      role="img"
      aria-label="PostiZar"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect x="1" y="1" width="34" height="34" rx="9" fill="#2A1670" stroke="#E2B84A" strokeWidth="1.5" />
      <path d="M11 11H25L12 25H26" stroke="#E2B84A" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <text x="44" y="26" fontSize="22" fontWeight="700" fill="currentColor" style={{ fontFamily: 'inherit' }}>
        Posti<tspan fill="#E2B84A">Zar</tspan>
      </text>
    </svg>
  );
};
