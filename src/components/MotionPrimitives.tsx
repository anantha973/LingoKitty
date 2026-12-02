import React, { useEffect, useState } from 'react';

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
