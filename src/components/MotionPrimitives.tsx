import React, { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';

interface AnimatedModalProps {
  open: boolean;
  onClose: () => void;
  labelledBy?: string;
  maxWidthClass?: string;
  surfaceClassName?: string;
  children: React.ReactNode;
}

/**
 * Centered modal primitive with asymmetric enter (220ms) / exit (170ms) timing,
 * scale(0.96 -> 1) + opacity entrance, backdrop click & Escape dismissal.
 */
export const AnimatedModal: React.FC<AnimatedModalProps> = ({
  open,
  onClose,
  labelledBy,
  maxWidthClass = 'max-w-md',
  surfaceClassName = 'bg-[#FFF9F3] border-2 border-[#E9D8C8] rounded-3xl p-6 shadow-lg',
  children,
}) => {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setVisible(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }

    setVisible(false);
    const timer = window.setTimeout(() => {
      setMounted(false);
    }, 185);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!mounted) return null;

  const state = visible ? 'open' : 'closed';

  return (
    <div
      data-state={state}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="modal-backdrop fixed inset-0 z-50 bg-[#49352D]/35 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
    >
      <div
        data-state={state}
        className={`modal-surface w-full ${maxWidthClass} ${surfaceClassName}`}
      >
        {children}
      </div>
    </div>
  );
};

interface ScaleProgressBarProps {
  /** Percentage from 0 to 100 */
  percent: number;
  /** Minimum visible percentage when percent > 0 (default 6, always 0 when percent === 0) */
  minNonZeroPct?: number;
  trackClassName: string;
  fillClassName: string;
  heightClassName?: string;
}

/**
 * GPU-composited progress bar animating transform: scaleX(...) instead of layout width.
 */
export const ScaleProgressBar: React.FC<ScaleProgressBarProps> = ({
  percent,
  minNonZeroPct = 6,
  trackClassName,
  fillClassName,
  heightClassName = 'h-2',
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const visualPct = clamped > 0 ? Math.max(minNonZeroPct, clamped) : 0;
  const scaleX = visualPct / 100;

  return (
    <div className={`w-full ${heightClassName} rounded-full overflow-hidden ${trackClassName}`}>
      <div
        className={`progress-fill-scale w-full h-full rounded-full ${fillClassName}`}
        style={{ transform: `scaleX(${scaleX})` }}
      />
    </div>
  );
};

interface CollapsibleRowProps {
  open: boolean;
  instant?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Smooth grid-template-rows + opacity disclosure wrapper for optional UI expansions.
 */
export const CollapsibleRow: React.FC<CollapsibleRowProps> = ({
  open,
  instant = false,
  className = '',
  children,
}) => {
  return (
    <div
      data-open={open ? 'true' : 'false'}
      data-instant={instant ? 'true' : undefined}
      aria-hidden={!open}
      className={`collapsible-grid ${className}`}
    >
      <div className="collapsible-inner">{children}</div>
    </div>
  );
};

export interface SlidingPillOption<T extends string> {
  value: T;
  disabled?: boolean;
  ariaLabel?: string;
  indicatorClassName?: string;
  buttonClassName?: string;
  renderContent: (isActive: boolean) => React.ReactNode;
}

interface SlidingPillSwitcherProps<T extends string> {
  value: T;
  options: SlidingPillOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  role?: 'tablist' | 'radiogroup' | 'group';
  containerClassName?: string;
  indicatorBaseClassName?: string;
  dataNoSwipeBack?: boolean;
}

/**
 * Segmented switcher with a single sliding background pill measured via
 * offsetLeft / offsetWidth and animated with transform: translate3d + width
 * at 240ms var(--ease-out). Skips transition on initial mount.
 */
export function SlidingPillSwitcher<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  role = 'group',
  containerClassName = '',
  indicatorBaseClassName = 'rounded-full',
  dataNoSwipeBack = false,
}: SlidingPillSwitcherProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pillRect, setPillRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [ready, setReady] = useState(false);

  const measureActive = useCallback(() => {
    const activeBtn = buttonRefs.current[value];
    if (!activeBtn) return;
    const next = {
      left: activeBtn.offsetLeft,
      top: activeBtn.offsetTop,
      width: activeBtn.offsetWidth,
      height: activeBtn.offsetHeight,
    };
    setPillRect((prev) => {
      if (
        prev &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.width === next.width &&
        prev.height === next.height
      ) {
        return prev;
      }
      return next;
    });
  }, [value]);

  useLayoutEffect(() => {
    measureActive();
  }, [measureActive, options.length]);

  // Enable transitions only after initial position is painted
  useEffect(() => {
    if (!pillRect || ready) return;
    const raf = window.requestAnimationFrame(() => {
      setReady(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [pillRect, ready]);

  // Keep pill aligned across viewport resizes and font load reflows
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        measureActive();
      });
      observer.observe(container);
      Object.values(buttonRefs.current).forEach((btn) => {
        if (btn) observer.observe(btn);
      });
      return () => observer.disconnect();
    }

    window.addEventListener('resize', measureActive);
    return () => window.removeEventListener('resize', measureActive);
  }, [measureActive, options.length]);

  const activeOption = options.find((o) => o.value === value);

  return (
    <div
      ref={containerRef}
      role={role}
      aria-label={ariaLabel}
      data-no-swipe-back={dataNoSwipeBack ? 'true' : undefined}
      className={`relative ${containerClassName}`}
    >
      {pillRect && (
        <span
          aria-hidden="true"
          data-ready={ready ? 'true' : 'false'}
          className={`sliding-pill-indicator z-0 ${indicatorBaseClassName} ${
            activeOption?.indicatorClassName ?? ''
          }`}
          style={{
            transform: `translate3d(${pillRect.left}px, ${pillRect.top}px, 0)`,
            width: `${pillRect.width}px`,
            height: `${pillRect.height}px`,
          }}
        />
      )}

      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[opt.value] = el;
            }}
            type="button"
            disabled={opt.disabled}
            aria-pressed={role === 'group' ? isActive : undefined}
            aria-selected={role === 'tablist' ? isActive : undefined}
            aria-checked={role === 'radiogroup' ? isActive : undefined}
            aria-label={opt.ariaLabel}
            role={
              role === 'tablist'
                ? 'tab'
                : role === 'radiogroup'
                ? 'radio'
                : undefined
            }
            onClick={() => {
              if (!opt.disabled) onChange(opt.value);
            }}
            className={`relative z-10 ${opt.buttonClassName ?? ''}`}
          >
            {opt.renderContent(isActive)}
          </button>
        );
      })}
    </div>
  );
}

