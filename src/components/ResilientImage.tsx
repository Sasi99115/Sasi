import { useState } from 'react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
}

export function ResilientImage({ src, alt, className = '' }: ResilientImageProps) {
  const [hasError, setHasError] = useState(false);

  if (hasError || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#002247] to-[#003B73] px-6 py-10 text-center text-white ${className}`}
      >
        <svg
          width="42"
          height="42"
          viewBox="0 0 40 40"
          fill="none"
          aria-hidden="true"
          className="mb-3"
        >
          <circle cx="20" cy="20" r="15" stroke="#FFFFFF" strokeWidth="1.6" />
          <circle cx="20" cy="20" r="4.5" stroke="#D51920" strokeWidth="2" />
          <path
            d="M20 5V11M20 29V35M5 20H11M29 20H35M9.4 9.4L13.6 13.6M26.4 26.4L30.6 30.6M30.6 9.4L26.4 13.6M13.6 26.4L9.4 30.6"
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
        <p className="font-heading text-sm font-semibold text-white max-w-xs">
          {alt}
        </p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
}
