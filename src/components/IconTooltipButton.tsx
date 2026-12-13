import React from 'react';

interface IconTooltipButtonProps {
  label: string;
  shortcut?: string;
  active?: boolean;
  tone?: 'default' | 'primary' | 'success' | 'danger' | 'accent';
  size?: 'sm' | 'md';
  placement?: 'bottom' | 'top';
  disabled?: boolean;
  badgeCount?: number;
  preserveFocus?: boolean;
  onClick?: () => void;
  className?: string;
  children: React.ReactNode;
}

/**
 * Clean, minimal icon-first button that reveals its descriptive label (and optional shortcut)
 * in a crisp instant tooltip on hover/focus, eliminating visual toolbar clutter.
 */
export const IconTooltipButton: React.FC<IconTooltipButtonProps> = ({
  label,
  shortcut,
  active = false,
  tone = 'default',
  size = 'sm',
  placement = 'bottom',
  disabled = false,
  badgeCount,
  preserveFocus = false,
  onClick,
  className = '',
  children,
}) => {
  const sizeCls = size === 'md' ? 'w-9 h-9' : 'w-8 h-8';

  const toneCls =
    tone === 'primary'
      ? 'bg-[#185ABD] text-white hover:bg-[#144CA3] shadow-2xs'
      : tone === 'success'
        ? 'bg-emerald-700 text-white hover:bg-emerald-800 shadow-2xs'
        : tone === 'danger'
          ? 'text-slate-600 hover:bg-red-600 hover:text-white'
          : tone === 'accent'
            ? active
              ? 'bg-[#E1ECFA] text-[#185ABD]'
              : 'text-[#185ABD] hover:bg-sky-50'
            : active
              ? 'bg-[#E1ECFA] text-[#185ABD]'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900';

  const tipPos =
    placement === 'top'
      ? 'bottom-full mb-1.5 left-1/2 -translate-x-1/2'
      : 'top-full mt-1.5 left-1/2 -translate-x-1/2';

  return (
    <div className="relative inline-flex items-center group">
      <button
        type="button"
        disabled={disabled}
        aria-label={shortcut ? `${label} (${shortcut})` : label}
        onMouseDown={
          preserveFocus
            ? (e) => {
                e.preventDefault();
                if (!disabled && onClick) onClick();
              }
            : undefined
        }
        onClick={preserveFocus ? undefined : onClick}
        className={`relative inline-flex items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#185ABD]/40 disabled:opacity-45 disabled:pointer-events-none ${sizeCls} ${toneCls} ${className}`}
      >
        {children}
        {typeof badgeCount === 'number' && badgeCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#185ABD] text-white text-[9px] font-bold font-mono flex items-center justify-center leading-none">
            {badgeCount}
          </span>
        )}
      </button>

      {/* Instant Minimal Hover Tooltip */}
      <span
        role="tooltip"
        className={`pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-100 absolute ${tipPos} z-[100] px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap shadow-lg flex items-center gap-1.5`}
      >
        <span>{label}</span>
        {shortcut && (
          <span className="text-[10px] font-mono text-slate-300 bg-white/10 px-1 py-0.2 rounded">
            {shortcut}
          </span>
        )}
      </span>
    </div>
  );
};
