import React from 'react';

interface TypeTestLoaderProps {
  status?: string;
  variant?: 'fullscreen' | 'panel';
  compact?: boolean;
}

const KEY_ROWS: Array<Array<{ label: string; delay?: string; isSpace?: boolean }>> = [
  [
    { label: 'Q' },
    { label: 'W' },
    { label: 'E', delay: '0.48s' },
    { label: 'R' },
    { label: 'T', delay: '0s' },
    { label: 'Y', delay: '0.16s' },
  ],
  [
    { label: 'A' },
    { label: 'S', delay: '0.8s' },
    { label: 'D' },
    { label: 'F' },
    { label: 'G' },
  ],
  [
    { label: 'Z' },
    { label: 'X' },
    { label: 'C' },
    { label: 'V' },
  ],
  [{ label: '', delay: '1.28s', isSpace: true }],
];

export const TypeTestLoader: React.FC<TypeTestLoaderProps> = ({
  status = 'Getting your keyboard ready...',
  variant = 'fullscreen',
  compact = false,
}) => {
  const containerClass =
    variant === 'fullscreen'
      ? 'fixed inset-0 z-[9999] grid place-items-center bg-[#101214]/95 backdrop-blur-sm text-[#F0F3F4] font-mono'
      : `w-full grid place-items-center bg-[#101214] text-[#F0F3F4] font-mono rounded-3xl border border-[#282F3A] ${
          compact ? 'py-8 px-4' : 'py-12 px-6'
        }`;

  return (
    <div className={containerClass} role="status" aria-live="polite">
      <div
        className={`flex flex-col items-center text-center w-[min(320px,88vw)] ${
          compact ? 'gap-5 scale-90' : 'gap-7'
        }`}
      >
        <div
          aria-hidden="true"
          className="typetest-keyboard-tray px-[14px] pt-[13px] pb-[17px] border border-[#282F3A] rounded-[15px] bg-[#1C242F] shadow-[0_5px_0_#080a0b,0_12px_28px_rgba(0,0,0,0.3)] grid gap-[7px]"
        >
          {KEY_ROWS.map((row, rIdx) => (
            <div key={rIdx} className="flex gap-[7px] justify-center">
              {row.map((keyItem, kIdx) => (
                <div
                  key={`${rIdx}-${kIdx}`}
                  className={`typetest-key ${keyItem.isSpace ? 'typetest-key-space' : ''} ${
                    keyItem.delay !== undefined ? 'typetest-key-active' : ''
                  }`}
                  style={
                    keyItem.delay !== undefined
                      ? ({ animationDelay: keyItem.delay } as React.CSSProperties)
                      : undefined
                  }
                >
                  {keyItem.label}
                </div>
              ))}
            </div>
          ))}
        </div>

        <div
          aria-hidden="true"
          className="flex items-center gap-0.5 text-[28px] font-bold tracking-[0.12em] leading-[1.1]"
        >
          <span className="text-[#F0F3F4]">TYPE</span>
          <span className="text-[#39C0FA]">TEST</span>
          <i className="typetest-cursor ml-1" />
        </div>

        <p className="m-0 text-xs tracking-[0.015em] text-[#BABABA]">{status}</p>

        <div className="typetest-track" aria-hidden="true">
          <span className="typetest-track-bar" />
        </div>
      </div>
    </div>
  );
};
