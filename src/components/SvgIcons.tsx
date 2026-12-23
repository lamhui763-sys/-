import React from 'react';

export function IslandCrestSvg({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="#181311" stroke="#D9C7A3" strokeWidth="2.2" />
      <circle cx="32" cy="32" r="24" stroke="#D9C7A3" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="3 3" />
      <circle cx="43" cy="21" r="6" fill="#C94A38" stroke="#16110E" strokeWidth="1.2" />
      <path d="M10 41 Q21 36 32 41 T54 41 L54 50 Q32 58 10 50 Z" fill="#1B4954" />
      <path d="M13 44 Q22 40 32 44 T51 44" stroke="#A7CED6" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M16 40 Q32 29 48 40 Z" fill="#CBB88A" stroke="#16110E" strokeWidth="1.4" />
      {/* Evergreen + Campfire silhouette */}
      <polygon points="24,38 18,38 22,26 19,26 24,15 29,26 26,26 30,38" fill="#345C3F" stroke="#16110E" strokeWidth="1.2" />
      <path d="M36 38 Q39 27 42 38 Z" fill="#E85D24" stroke="#16110E" strokeWidth="1.2" />
      <polygon points="32,4 34,10 30,10" fill="#D9C7A3" />
    </svg>
  );
}

/**
 * Iconic Don't Starve Rotating Day (Gold) / Dusk (Red-Orange) / Night (Charcoal) Clock Dial
 */
export function DayClockDialSvg({
  day,
  dayTime,
  className = 'w-14 h-14',
}: {
  day: number;
  dayTime: number;
  className?: string;
}) {
  // 0..0.56 Day (201.6°), 0.56..0.76 Dusk (72°), 0.76..1.0 Night (86.4°)
  const r = 22;
  const c = 2 * Math.PI * r;
  const dayLen = c * 0.56;
  const duskLen = c * 0.2;
  const nightLen = c * 0.24;
  const needleDeg = dayTime * 360 - 90;

  return (
    <svg viewBox="0 0 64 64" className={className} aria-label={`第 ${day} 天時間鐘`}>
      <circle cx="32" cy="32" r="29" fill="#171311" stroke="#D9C7A3" strokeWidth="2.2" />
      {/* Day wedge */}
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke="#D99B38"
        strokeWidth="9"
        strokeDasharray={`${dayLen} ${c}`}
        transform="rotate(-90 32 32)"
      />
      {/* Dusk wedge */}
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke="#B84B3C"
        strokeWidth="9"
        strokeDasharray={`${duskLen} ${c}`}
        strokeDashoffset={-dayLen}
        transform="rotate(-90 32 32)"
      />
      {/* Night wedge */}
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke="#272A36"
        strokeWidth="9"
        strokeDasharray={`${nightLen} ${c}`}
        strokeDashoffset={-(dayLen + duskLen)}
        transform="rotate(-90 32 32)"
      />
      <circle cx="32" cy="32" r="16" fill="#1C1613" stroke="#D9C7A3" strokeWidth="1.5" />
      {/* Clock hand */}
      <g transform={`rotate(${needleDeg + 90} 32 32)`}>
        <polygon points="32,5 34.5,14 29.5,14" fill="#F6C445" stroke="#16110E" strokeWidth="1" />
      </g>
      <text
        x="32"
        y="30"
        textAnchor="middle"
        fill="#D9C7A3"
        fontSize="7.5"
        fontWeight="600"
        fontFamily="Noto Sans TC, sans-serif"
      >
        DAY
      </text>
      <text
        x="32"
        y="40"
        textAnchor="middle"
        fill="#F7F1E5"
        fontSize="11.5"
        fontWeight="700"
        fontFamily="JetBrains Mono, monospace"
      >
        {day}
      </text>
    </svg>
  );
}

export function HeartIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 20.5s-7-4.6-9.2-8.7C1.1 8.6 3.1 4.8 6.8 4.8c2.1 0 3.9 1.2 5.2 3 1.3-1.8 3.1-3 5.2-3 3.7 0 5.7 3.8 4 7-2.2 4.1-9.2 8.7-9.2 8.7z"
        fill="#C94A38"
        stroke="#16110E"
        strokeWidth="1.8"
      />
    </svg>
  );
}

export function SanityIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M8.5 5A3.5 3.5 0 0 0 5 8.5c0 .9.3 1.7.9 2.3A3.5 3.5 0 0 0 6 17a3.5 3.5 0 0 0 5.5 2.1h1A3.5 3.5 0 0 0 18 17a3.5 3.5 0 0 0 .1-6.2c.6-.6.9-1.4.9-2.3A3.5 3.5 0 0 0 15.5 5c-1.2 0-2.3.6-2.9 1.5h-1.2C10.8 5.6 9.7 5 8.5 5Z"
        fill="#D99B38"
        stroke="#16110E"
        strokeWidth="1.6"
      />
      <line x1="12" y1="6.5" x2="12" y2="18.5" stroke="#16110E" strokeWidth="1.3" />
    </svg>
  );
}

export function FoodIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="13" r="7" fill="#D9822B" stroke="#16110E" strokeWidth="1.7" />
      <path d="M12 6 C14 3 18 4 17 7 C15 7 13 7 12 6 Z" fill="#4E8758" stroke="#16110E" strokeWidth="1.3" />
      <circle cx="9.5" cy="11.5" r="1.5" fill="#F6C270" />
    </svg>
  );
}

export function WaterIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 3 C12 3 5.5 11.2 5.5 15.2 C5.5 18.8 8.4 21.5 12 21.5 C15.6 21.5 18.5 18.8 18.5 15.2 C18.5 11.2 12 3 12 3 Z"
        fill="#38A3C7"
        stroke="#16110E"
        strokeWidth="1.7"
      />
      <path d="M9.5 14.5 C9.5 16.5 10.6 18 12 18.3" stroke="#BDE8F5" strokeWidth="1.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function WoodIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="3" y="8" width="18" height="8" rx="3" fill="#8B5A34" stroke="#16110E" strokeWidth="1.7" />
      <ellipse cx="18.5" cy="12" rx="2" ry="3.5" fill="#D4B288" stroke="#16110E" strokeWidth="1.3" />
    </svg>
  );
}

export function TwigsIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M5 19 L19 5 M11 13 L7 6 M14 10 L19 13" stroke="#A67B51" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function GrassIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M7 19 Q5 10 9 5 M12 19 Q12 9 14 4 M17 19 Q19 11 16 6" stroke="#C6B159" strokeWidth="2.2" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function StoneIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <polygon
        points="5,17 4,11 9,6 16,7 20,13 17,18"
        fill="#8A949E"
        stroke="#16110E"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FlintIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <polygon
        points="12,3 18,12 14,20 7,17 6,9"
        fill="#4B5563"
        stroke="#16110E"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <line x1="12" y1="3" x2="11" y2="18" stroke="#9CA3AF" strokeWidth="1.2" />
    </svg>
  );
}

export function GoldIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <polygon
        points="5,16 8,7 16,6 20,14 14,19"
        fill="#EAB308"
        stroke="#16110E"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FlowerIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="7" r="3" fill="#E87A90" stroke="#16110E" strokeWidth="1.3" />
      <circle cx="17" cy="12" r="3" fill="#E87A90" stroke="#16110E" strokeWidth="1.3" />
      <circle cx="12" cy="17" r="3" fill="#E87A90" stroke="#16110E" strokeWidth="1.3" />
      <circle cx="7" cy="12" r="3" fill="#E87A90" stroke="#16110E" strokeWidth="1.3" />
      <circle cx="12" cy="12" r="2.8" fill="#FDE047" stroke="#16110E" strokeWidth="1.2" />
    </svg>
  );
}

export function CrockMealIconSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M5 13 H19 C19 18 15.5 20 12 20 C8.5 20 5 18 5 13 Z" fill="#C94A38" stroke="#16110E" strokeWidth="1.6" />
      <ellipse cx="12" cy="13" rx="7" ry="2.5" fill="#EAB308" stroke="#16110E" strokeWidth="1.4" />
      <path d="M9 8 Q10 6 9 4 M14 8 Q15 6 14 4" stroke="#E8D7B4" strokeWidth="1.4" strokeLinecap="round" fill="none" />
    </svg>
  );
}
