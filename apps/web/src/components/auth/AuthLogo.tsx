interface AuthLogoProps {
  size?: 'sm' | 'md' | 'lg';
}

const sizes = {
  sm: { dimension: 48, containerClass: 'w-12 h-12' },
  md: { dimension: 64, containerClass: 'w-16 h-16' },
  lg: { dimension: 80, containerClass: 'w-20 h-20' },
};

export function AuthLogo({ size = 'md' }: AuthLogoProps) {
  const { dimension, containerClass } = sizes[size];

  return (
    <div
      className={`
        relative
        ${containerClass}
        mx-auto
        rounded-2xl
        border
        border-[#0ea5e9]
        bg-white
        p-1
        shadow-[0_6px_18px_rgba(14,165,233,0.14)]
        flex
        items-center
        justify-center
        overflow-hidden
      `}
    >
      <img
        src="/logo_bioceramic.jpg"
        alt="AutaMedica"
        width={dimension}
        height={dimension}
        className="h-full w-full rounded-xl object-contain"
      />
    </div>
  );
}
