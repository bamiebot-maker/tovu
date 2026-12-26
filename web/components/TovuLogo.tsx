import React, { useId } from 'react';

export function TovuLogo({ size = 32 }: { size?: number }) {
  const gradId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="TOVU Logo"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D9FF4D" />
          <stop offset="55%" stopColor="#C4F135" />
          <stop offset="100%" stopColor="#84CC16" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${gradId})`} />
      <path
        d="M20 8.5L30 13.2V20.6C30 26.5 25.8 31.1 20 32.8C14.2 31.1 10 26.5 10 20.6V13.2L20 8.5Z"
        fill="rgba(10,13,11,0.14)"
        stroke="#0A0D0B"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path
        d="M15.5 20.3L18.6 23.4L25 17"
        stroke="#0A0D0B"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
