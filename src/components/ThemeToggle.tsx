import React, { useState, useEffect } from 'react';
import { Sun, Moon, ChevronUp } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const ThemeToggle: React.FC = () => {
  const { theme, toggleTheme } = useApp();
  const isLight = theme === 'light';
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 280);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      {/* Vertical floating pill theme toggle with oversized knob matching reference */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
        title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
        className={`fixed right-3 sm:right-4 top-1/2 -translate-y-1/2 z-50 w-[40px] h-[116px] rounded-full ring-[3px] flex flex-col items-center justify-between transition-colors duration-200 cursor-pointer select-none group overflow-visible focus-visible:outline-none focus-visible:ring-[#39C0FA] ${
          isLight
            ? 'bg-[#E6ECF5] ring-[#CBD5E1] shadow-[0_8px_24px_rgba(15,23,42,0.12)]'
            : 'bg-[#2C333F] ring-[#3B4250] shadow-[0_10px_28px_rgba(0,0,0,0.5)]'
        }`}
      >
        {/* Vertical mode label sitting in the open half of the track */}
        <span
          className={`pointer-events-none select-none text-[13px] font-medium tracking-[0.04em] leading-none transition-opacity duration-200 ${
            isLight
              ? 'mt-auto mb-3.5 text-[#475569]'
              : 'mt-3.5 mb-auto text-[#CBD5E1]'
          }`}
          style={{ writingMode: 'vertical-rl' }}
        >
          {isLight ? 'Dark' : 'Light'}
        </span>

        {/* Oversized protruding circular knob that glides smoothly between top and bottom */}
        <span
          className={`absolute left-1/2 -top-[6px] w-[52px] h-[52px] rounded-full bg-white flex items-center justify-center shadow-[0_6px_18px_rgba(0,0,0,0.32)] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] -translate-x-1/2 group-hover:scale-105 ${
            isLight ? 'translate-y-0' : 'translate-y-[76px]'
          }`}
        >
          <span
            className={`w-[38px] h-[38px] rounded-full flex items-center justify-center transition-colors duration-200 ${
              isLight ? 'bg-[#FFF0E0]' : 'bg-[#FFD4D4]'
            }`}
          >
            {isLight ? (
              <Sun className="w-[21px] h-[21px] text-[#F47025] fill-[#F47025]/25" strokeWidth={2.2} />
            ) : (
              <Moon className="w-[20px] h-[20px] text-[#FF5B5C] fill-[#FF5B5C]" strokeWidth={1.8} />
            )}
          </span>
        </span>
      </button>

      {/* Scroll-to-top button matching bottom-right circular indicator */}
      {showScrollTop && (
        <button
          type="button"
          onClick={scrollToTop}
          aria-label="Scroll to top"
          title="Back to top"
          className={`fixed right-4 bottom-5 z-40 w-10 h-10 rounded-full border-2 border-[#F47025] text-[#F47025] flex items-center justify-center transition-all cursor-pointer ${
            isLight
              ? 'bg-white hover:bg-[#FFF5EE] shadow-[0_4px_14px_rgba(15,23,42,0.12)]'
              : 'bg-[#101214] hover:bg-[#1C242F] shadow-[0_4px_14px_rgba(0,0,0,0.5)]'
          }`}
        >
          <ChevronUp className="w-5 h-5" />
        </button>
      )}
    </>
  );
};
