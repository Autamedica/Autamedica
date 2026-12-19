import type { CSSProperties, ReactNode } from 'react';

interface AuthCardProps {
  children: ReactNode;
  onClick?: () => void;
  selected?: boolean;
  icon?: ReactNode;
  accentColor?: string;
}

export function AuthCard({
  children,
  onClick,
  selected = false,
  icon,
  accentColor = 'var(--au-accent)',
}: AuthCardProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      style={{ '--auth-card-accent': accentColor } as CSSProperties}
      className={`
        w-full p-4 bg-[var(--au-surface)] border-2 rounded-xl
        transition-all duration-200 text-left flex items-start gap-3
        focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9]
        ${selected
          ? 'bg-[#f0f9ff] border-[var(--auth-card-accent)] shadow-sm shadow-[#0ea5e9]/15'
          : 'border-[var(--au-border)] hover:border-[var(--au-hover-border)] hover:bg-[var(--au-hover)]'
        }
      `}
    >
      {icon && (
        <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-[var(--au-hover)] border border-[var(--au-border)] flex items-center justify-center text-[var(--au-text-primary)]">
          {icon}
        </div>
      )}
      <div className="flex-1">
        {children}
      </div>
    </button>
  );
}
