import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface AuthButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost';
  fullWidth?: boolean;
  loading?: boolean;
}

export function AuthButton({
  children,
  type = 'button',
  variant = 'primary',
  disabled = false,
  fullWidth = false,
  loading = false,
  className,
  ...rest
}: AuthButtonProps) {
  const baseStyles = `
    px-5 py-2.5 rounded-xl font-semibold transition-colors duration-200
    flex items-center justify-center gap-2
    ${fullWidth ? 'w-full' : ''}
    ${disabled || loading ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
  `;

  const variants = {
    primary: `
      border border-[#0ea5e9] bg-[#0ea5e9] text-[#050505] font-bold
      shadow-[0_4px_14px_rgba(14,165,233,0.22)]
      ${!disabled && !loading ? 'hover:bg-[#0ea5e9]/90 active:bg-[#0ea5e9]/85' : ''}
    `,
    secondary: `
      border border-[#bae6fd] bg-white text-[#050505]
      ${!disabled && !loading ? 'hover:border-[#0ea5e9] hover:bg-[#f0f9ff] active:bg-[#e0f2fe]' : ''}
    `,
    ghost: `
      border border-transparent bg-transparent text-[#334155]
      ${!disabled && !loading ? 'hover:text-[#050505] hover:bg-[#f0f9ff]' : ''}
    `,
  };

  return (
    <button
      type={type}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={`${baseStyles} ${variants[variant]} ${className ?? ''}`.trim()}
      {...rest}
    >
      {loading && (
        <svg className="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24" aria-hidden="true">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
      )}
      {children}
    </button>
  );
}
