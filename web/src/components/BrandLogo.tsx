interface BrandLogoProps {
  subtitle?: string;
  badge?: string;
  size?: 'sm' | 'md';
}

export function BrandLogo({ subtitle, badge, size = 'md' }: BrandLogoProps) {
  const iconBox = size === 'sm' ? 'h-8 w-8 rounded-lg' : 'h-9 w-9 rounded-xl';
  const titleSize = size === 'sm' ? 'text-[15px]' : 'text-[17px]';

  return (
    <div className="flex items-center gap-2.5">
      <span
        className={`flex shrink-0 items-center justify-center bg-[#E94E24] text-white shadow-[0_3px_10px_rgba(233,78,36,0.28)] ${iconBox}`}
      >
        <svg viewBox="0 0 32 32" fill="none" className="h-5 w-5" aria-hidden="true">
          <path
            d="M7 11.5V8.5C7 7.67 7.67 7 8.5 7H11.5M20.5 7H23.5C24.33 7 25 7.67 25 8.5V11.5M25 20.5V23.5C25 24.33 24.33 25 23.5 25H20.5M11.5 25H8.5C7.67 25 7 24.33 7 23.5V20.5"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="16" cy="13.2" r="3" fill="currentColor" />
          <path
            d="M11.4 20.8C12.3 18.2 14 17 16 17C18 17 19.7 18.2 20.6 20.8"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </span>

      <div className="min-w-0 leading-tight">
        <div className="flex items-center gap-1.5">
          <span className={`font-extrabold tracking-tight text-[#111418] ${titleSize}`}>
            Run<span className="text-[#E94E24]">ROOE</span>
          </span>
          {badge && (
            <span className="rounded-md bg-[#111418] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              {badge}
            </span>
          )}
        </div>
        {subtitle && (
          <span className="block truncate text-[11px] font-medium text-[#5A6270]">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
