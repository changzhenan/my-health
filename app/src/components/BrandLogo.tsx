import { useId } from "react";

export function BrandLogo({ size = 28, className = "" }: { size?: number; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const bgId = `ha_bg_${uid}`;
  const warmId = `ha_warm_${uid}`;
  const coolId = `ha_cool_${uid}`;
  const shId = `ha_sh_${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="256" y1="0" x2="256" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#F2F4F8" />
        </linearGradient>
        <linearGradient id={warmId} x1="130" y1="380" x2="340" y2="140" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF3B30" />
          <stop offset="55%" stopColor="#FF6B35" />
          <stop offset="100%" stopColor="#FFB340" />
        </linearGradient>
        <linearGradient id={coolId} x1="310" y1="380" x2="380" y2="136" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0A84FF" />
          <stop offset="55%" stopColor="#22B8CF" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
        <filter id={shId} x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="10" stdDeviation="12" floodColor="#1D2433" floodOpacity="0.13" />
        </filter>
      </defs>
      <rect width="512" height="512" rx="115" fill={`url(#${bgId})`} />
      <rect x="1.5" y="1.5" width="509" height="509" rx="113.5" stroke="#000000" strokeOpacity="0.06" strokeWidth="3" />
      <g filter={`url(#${shId})`}>
        <path d="M192 142 L144 370" stroke={`url(#${warmId})`} strokeWidth="52" strokeLinecap="round" />
        <path d="M168 268 L344 242" stroke={`url(#${warmId})`} strokeWidth="46" strokeLinecap="round" />
      </g>
      <path
        d="M368 142 L320 370"
        stroke={`url(#${coolId})`}
        strokeWidth="52"
        strokeLinecap="round"
        style={{ mixBlendMode: "multiply" }}
      />
    </svg>
  );
}
