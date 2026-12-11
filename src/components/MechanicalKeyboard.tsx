import React, { useState, useEffect } from 'react';
import { soundController, SWITCH_PROFILES, MechanicalSwitchType } from '../utils/audio';
import { Volume2, VolumeX, ChevronDown, ChevronUp } from 'lucide-react';

export type KeyboardTheme = 'cyberpunk' | 'retro84' | 'stealth' | 'chalk';

interface KeyConfig {
  code: string;
  label: string;
  width?: string;
  sub?: string;
}

const KEYBOARD_ROWS: KeyConfig[][] = [
  [
    { code: 'Escape', label: 'ESC', width: 'w-10' },
    { code: 'Digit1', label: '1', sub: '!' },
    { code: 'Digit2', label: '2', sub: '@' },
    { code: 'Digit3', label: '3', sub: '#' },
    { code: 'Digit4', label: '4', sub: '$' },
    { code: 'Digit5', label: '5', sub: '%' },
    { code: 'Digit6', label: '6', sub: '^' },
    { code: 'Digit7', label: '7', sub: '&' },
    { code: 'Digit8', label: '8', sub: '*' },
    { code: 'Digit9', label: '9', sub: '(' },
    { code: 'Digit0', label: '0', sub: ')' },
    { code: 'Minus', label: '-', sub: '_' },
    { code: 'Equal', label: '=', sub: '+' },
    { code: 'Backspace', label: 'BACK', width: 'w-16' },
  ],
  [
    { code: 'Tab', label: 'TAB', width: 'w-14' },
    { code: 'KeyQ', label: 'Q' },
    { code: 'KeyW', label: 'W' },
    { code: 'KeyE', label: 'E' },
    { code: 'KeyR', label: 'R' },
    { code: 'KeyT', label: 'T' },
    { code: 'KeyY', label: 'Y' },
    { code: 'KeyU', label: 'U' },
    { code: 'KeyI', label: 'I' },
    { code: 'KeyO', label: 'O' },
    { code: 'KeyP', label: 'P' },
    { code: 'BracketLeft', label: '[', sub: '{' },
    { code: 'BracketRight', label: ']', sub: '}' },
    { code: 'Backslash', label: '\\', sub: '|', width: 'w-12' },
  ],
  [
    { code: 'CapsLock', label: 'CAPS', width: 'w-16' },
    { code: 'KeyA', label: 'A' },
    { code: 'KeyS', label: 'S' },
    { code: 'KeyD', label: 'D' },
    { code: 'KeyF', label: 'F' },
    { code: 'KeyG', label: 'G' },
    { code: 'KeyH', label: 'H' },
    { code: 'KeyJ', label: 'J' },
    { code: 'KeyK', label: 'K' },
    { code: 'KeyL', label: 'L' },
    { code: 'Semicolon', label: ';', sub: ':' },
    { code: 'Quote', label: "'", sub: '"' },
    { code: 'Enter', label: 'ENTER', width: 'w-20' },
  ],
  [
    { code: 'ShiftLeft', label: 'SHIFT', width: 'w-20' },
    { code: 'KeyZ', label: 'Z' },
    { code: 'KeyX', label: 'X' },
    { code: 'KeyC', label: 'C' },
    { code: 'KeyV', label: 'V' },
    { code: 'KeyB', label: 'B' },
    { code: 'KeyN', label: 'N' },
    { code: 'KeyM', label: 'M' },
    { code: 'Comma', label: ',', sub: '<' },
    { code: 'Period', label: '.', sub: '>' },
    { code: 'Slash', label: '/', sub: '?' },
    { code: 'ShiftRight', label: 'SHIFT', width: 'w-24' },
  ],
  [
    { code: 'ControlLeft', label: 'CTRL', width: 'w-14' },
    { code: 'AltLeft', label: 'ALT', width: 'w-12' },
    { code: 'Space', label: 'SPACE', width: 'flex-1 min-w-[180px]' },
    { code: 'AltRight', label: 'ALT', width: 'w-12' },
    { code: 'ControlRight', label: 'CTRL', width: 'w-14' },
  ]
];

interface MechanicalKeyboardProps {
  interactive?: boolean;
  compact?: boolean;
  className?: string;
  onKeyAction?: (key: string) => void;
}

export const MechanicalKeyboard: React.FC<MechanicalKeyboardProps> = ({
  interactive = true,
  compact = false,
  className = '',
  onKeyAction
}) => {
  const [pressedKeys, setPressedKeys] = useState<Set<string>>(new Set());
  const [theme, setTheme] = useState<KeyboardTheme>('cyberpunk');
  const [switchType, setSwitchType] = useState<MechanicalSwitchType>('panda');
  const [isExpanded, setIsExpanded] = useState(!compact);
  const [soundOn, setSoundOn] = useState(soundController.enabled);

  useEffect(() => {
    soundController.setSwitch(switchType);
  }, [switchType]);

  useEffect(() => {
    if (!interactive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      setPressedKeys(prev => {
        const next = new Set(prev);
        next.add(e.code);
        return next;
      });
      soundController.playKeyClick();
      if (onKeyAction) onKeyAction(e.key);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      setPressedKeys(prev => {
        const next = new Set(prev);
        next.delete(e.code);
        return next;
      });
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [interactive, onKeyAction]);

  const handleManualKeyClick = (code: string, label: string) => {
    soundController.playKeyClick();
    setPressedKeys(prev => new Set(prev).add(code));
    setTimeout(() => {
      setPressedKeys(prev => {
        const next = new Set(prev);
        next.delete(code);
        return next;
      });
    }, 120);
    if (onKeyAction) onKeyAction(label);
  };

  const currentSwitchInfo = SWITCH_PROFILES.find(s => s.id === switchType) || SWITCH_PROFILES[3];

  // Theme styling configurations
  const themeStyles = {
    cyberpunk: {
      chassis: 'bg-[#1C242F] border-[#39C0FA]/30',
      keyBase: 'bg-[#111822] border-[#282F3A] text-[#F0F3F4] hover:border-[#39C0FA]/60',
      keyPressed: 'bg-[#03519B] text-white border-[#39C0FA] translate-y-1',
      accentKey: 'bg-[#03519B]/20 border-[#39C0FA]/40 text-[#39C0FA]',
      escKey: 'bg-rose-950/70 border-rose-500/50 text-rose-300',
      spaceKey: 'border-[#282F3A]',
    },
    retro84: {
      chassis: 'bg-[#1e1e1e] border-[#38332a]',
      keyBase: 'bg-[#d8d3c5] border-[#b0a996] text-[#2c2824] hover:bg-[#eae5d8]',
      keyPressed: 'bg-[#F47025] text-[#101214] border-[#DC601C] translate-y-1',
      accentKey: 'bg-[#9f9a8d] border-[#7d786d] text-slate-900 font-semibold',
      escKey: 'bg-[#c94a29] border-[#912d14] text-white font-semibold',
      spaceKey: 'bg-[#d8d3c5] border-[#b0a996]',
    },
    stealth: {
      chassis: 'bg-[#101214] border-[#282F3A]',
      keyBase: 'bg-[#1C242F] border-[#282F3A] text-[#BABABA] hover:border-[#39C0FA]/50',
      keyPressed: 'bg-[#03519B] text-white border-[#39C0FA] translate-y-1',
      accentKey: 'bg-[#22272E] border-[#282F3A] text-[#BABABA]',
      escKey: 'bg-[#22272E] border-[#282F3A] text-[#39C0FA]',
      spaceKey: 'border-[#282F3A]',
    },
    chalk: {
      chassis: 'bg-[#1C242F] border-[#282F3A]',
      keyBase: 'bg-[#22272E] border-[#282F3A] text-[#F0F3F4] hover:border-[#F47025]/60',
      keyPressed: 'bg-[#F47025] text-[#101214] border-[#FF8F3C] translate-y-1',
      accentKey: 'bg-[#03519B]/25 border-[#39C0FA]/40 text-[#39C0FA]',
      escKey: 'bg-rose-900/60 border-rose-500/50 text-rose-300',
      spaceKey: 'border-[#282F3A]',
    }
  };

  const st = themeStyles[theme];

  return (
    <div className={`w-full rounded-2xl border transition-all ${st.chassis} ${className}`}>
      {/* Mechanical Keyboard Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#282F3A] bg-[#1C242F] rounded-t-2xl">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full animate-pulse"
              style={{ backgroundColor: currentSwitchInfo.color }}
            />
            <span className="font-mono text-xs font-semibold text-[#F0F3F4]">
              {currentSwitchInfo.name}
            </span>
            <span className="text-xs font-mono text-[#BABABA]">
              {currentSwitchInfo.category}
            </span>
          </div>
        </div>

        {/* Controls: Switch Selector, Theme, Sound, Collapse */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Switch Picker */}
          <div className="flex items-center gap-1 bg-[#111822] p-1 rounded-xl border border-[#282F3A]">
            {SWITCH_PROFILES.map(sw => (
              <button
                key={sw.id}
                onClick={() => {
                  setSwitchType(sw.id);
                  soundController.setSwitch(sw.id);
                  soundController.playKeyClick(sw.id);
                }}
                className={`px-2 py-0.5 rounded-lg text-xs font-mono transition-all cursor-pointer ${
                  switchType === sw.id
                    ? 'bg-[#03519B] text-white font-semibold'
                    : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                }`}
                title={`${sw.name}: ${sw.description}`}
              >
                {sw.category}
              </button>
            ))}
          </div>

          {/* Theme Picker */}
          <div className="flex items-center gap-1 bg-[#111822] p-1 rounded-xl border border-[#282F3A]">
            {(['cyberpunk', 'retro84', 'stealth', 'chalk'] as KeyboardTheme[]).map(th => (
              <button
                key={th}
                onClick={() => setTheme(th)}
                className={`px-2 py-0.5 rounded-lg text-xs font-mono capitalize transition-all cursor-pointer ${
                  theme === th
                    ? 'bg-[#22272E] text-[#39C0FA] font-semibold border border-[#39C0FA]/40'
                    : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                }`}
              >
                {th === 'retro84' ? 'Retro 84' : th}
              </button>
            ))}
          </div>

          {/* Sound Toggle */}
          <button
            onClick={() => {
              const next = !soundOn;
              setSoundOn(next);
              soundController.enabled = next;
            }}
            className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
              soundOn
                ? 'bg-[#22272E] text-[#39C0FA] border-[#39C0FA]/35'
                : 'bg-[#111822] text-[#808080] border-[#282F3A]'
            }`}
            title={soundOn ? 'Switch sound enabled' : 'Muted'}
          >
            {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          {/* Toggle Expand/Collapse */}
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1.5 rounded-lg bg-[#111822] hover:bg-[#22272E] text-[#BABABA] hover:text-[#F0F3F4] border border-[#282F3A] text-xs cursor-pointer"
            title={isExpanded ? 'Hide Keyboard View' : 'Show Keyboard View'}
          >
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Interactive 60% Layout Keyboard Surface */}
      {isExpanded && (
        <div className="p-4 sm:p-5 overflow-x-auto select-none">
          <div className="min-w-[620px] max-w-4xl mx-auto flex flex-col gap-1.5 p-3 rounded-xl bg-[#111822] border border-[#282F3A]">
            {KEYBOARD_ROWS.map((row, rIdx) => (
              <div key={rIdx} className="flex gap-1.5 justify-center">
                {row.map(k => {
                  const isPressed = pressedKeys.has(k.code);
                  let keySpecificStyle = st.keyBase;
                  if (k.code === 'Escape') keySpecificStyle = st.escKey;
                  else if (['Backspace', 'Tab', 'Enter', 'ShiftLeft', 'ShiftRight', 'CapsLock', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight'].includes(k.code)) {
                    keySpecificStyle = st.accentKey;
                  }

                  const activeStyle = isPressed ? st.keyPressed : keySpecificStyle;

                  return (
                    <button
                      key={k.code}
                      onClick={() => handleManualKeyClick(k.code, k.label)}
                      className={`
                        ${k.width || 'w-10 sm:w-11'} h-10 sm:h-11 rounded-lg border flex flex-col items-center justify-center
                        font-mono text-xs font-bold transition-all duration-75 relative
                        ${activeStyle}
                      `}
                    >
                      {k.sub && (
                        <span className="text-[9px] opacity-60 leading-none">{k.sub}</span>
                      )}
                      <span className="leading-tight">{k.label}</span>

                      {/* Under-key switch stem glow when pressed */}
                      {isPressed && (
                        <span
                          className="absolute inset-0 rounded-lg blur-[2px] opacity-40 pointer-events-none"
                          style={{ backgroundColor: currentSwitchInfo.color }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="mt-3 text-center text-xs font-mono text-slate-500">
            <span>Actuation feedback: Type on your physical keyboard to see mechanical switch actuation and hear acoustic profiles.</span>
          </div>
        </div>
      )}
    </div>
  );
};
