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
      {/* Vertical right-edge theme pill matching reference light & dark toggle */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
        title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
        className={`fixed right-0 top-1/2 -translate-y-1/2 z-50 w-12 sm:w-13 h-32 sm:h-36 px-1.5 py-3 rounded-l-2xl border-y border-l border-r-0 flex flex-col items-center justify-between transition-all duration-200 cursor-pointer select-none group ${
          isLight
            ? 'bg-white border-[#DCE6F2] text-[#475569] shadow-[-4px_6px_20px_rgba(15,23,42,0.12)] hover:bg-[#F8FAFC]'
            : 'bg-[#1C242F] border-[#282F3A] text-[#BABABA] shadow-[-4px_6px_20px_rgba(0,0,0,0.55)] hover:bg-[#22272E]'
        }`}
      >
        {isLight ? (
          <>
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#FFE8E8] flex items-center justify-center text-[#FF5B5C] shrink-0 shadow-sm transition-transform duration-200 group-hover:scale-105">
              <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-[#FF5B5C]" />
            </span>
            <span
              className="text-xs sm:text-[13px] font-semibold text-[#475569] tracking-wide select-none py-1 leading-none"
              style={{ writingMode: 'vertical-rl' }}
            >
              Dark
            </span>
          </>
        ) : (
          <>
            <span
              className="text-xs sm:text-[13px] font-semibold text-[#CBD5E1] tracking-wide select-none py-1 leading-none"
              style={{ writingMode: 'vertical-rl' }}
            >
              Light
            </span>
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white flex items-center justify-center text-[#FF5B5C] shrink-0 shadow-md transition-transform duration-200 group-hover:scale-105">
              <Moon className="w-4 h-4 sm:w-5 sm:h-5 fill-[#FF5B5C] text-[#FF5B5C]" />
            </span>
          </>
        )}
      </button>

      {/* Scroll-to-top button matching reference bottom-right circular indicator */}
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
