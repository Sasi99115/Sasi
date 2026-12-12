interface HpclLogoProps {
  size?: 'sm' | 'md' | 'lg';
}

export function HpclLogo({ size = 'sm' }: HpclLogoProps) {
  const dimension = size === 'lg' ? 56 : size === 'md' ? 42 : 34;

  return (
    <svg
      width={dimension}
      height={dimension}
      viewBox="0 0 100 100"
      fill="none"
      role="img"
      aria-label="HPCL Official Logo"
      className="shrink-0"
    >
      {/* Outer white border for sharp contrast on dark or light backgrounds */}
      <circle cx="50" cy="50" r="48" fill="#FFFFFF" />
      {/* HPCL Blue outer ring */}
      <circle cx="50" cy="50" r="44" fill="#003B73" />
      {/* Inner crisp white emblem disc */}
      <circle cx="50" cy="50" r="37" fill="#FFFFFF" />

      {/* Lower HPCL Red semicircular base arc */}
      <path
        d="M 15.5 64 A 37 37 0 0 0 84.5 64 Z"
        fill="#D51920"
      />

      {/* HPCL Blue horizontal accent band */}
      <rect x="13.5" y="59" width="73" height="6.5" fill="#003B73" />

      {/* Bold Red "H" */}
      <path
        d="M 24 27 H 32 V 39 H 42 V 27 H 50 V 55 H 42 V 45 H 32 V 55 H 24 Z"
        fill="#D51920"
      />

      {/* Bold Blue "P" */}
      <path
        d="M 55 27 H 69 C 75.5 27 79.5 30.8 79.5 36.5 C 79.5 42.2 75.5 46 69 46 H 63 V 55 H 55 Z M 63 33.2 V 39.8 H 68.2 C 70.6 39.8 72 38.5 72 36.5 C 72 34.5 70.6 33.2 68.2 33.2 Z"
        fill="#003B73"
      />

      {/* Crisp White "HPCL" wordmark on lower red arc */}
      <text
        x="50"
        y="79"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="11.5"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, sans-serif"
        letterSpacing="1.2"
      >
        HPCL
      </text>
    </svg>
  );
}
