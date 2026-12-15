export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.95} viewBox="0 0 200 190" aria-hidden="true">
      <path d="M138 34 L166 2 L180 56 Z" fill="#14B8A6" />
      <path
        d="M100 178 C40 138 14 102 14 72 C14 42 38 24 62 24 C80 24 93 34 100 47 C107 34 120 24 138 24 C162 24 186 42 186 72 C186 102 160 138 100 178 Z"
        fill="#14B8A6"
      />
      <path d="M40 30 C14 34 4 80 16 106 C24 122 46 110 52 82 C56 60 54 40 40 30 Z" fill="#0F766E" />
      <path d="M62 92 Q72 82 82 92 M118 92 Q128 82 138 92" stroke="#123B38" strokeWidth="7" fill="none" strokeLinecap="round" />
      <ellipse cx="100" cy="110" rx="10" ry="7" fill="#123B38" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="font-display text-[26px] leading-none text-ink">le cuddles</span>
    </span>
  );
}
