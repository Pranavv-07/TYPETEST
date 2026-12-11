import React, { useState, useEffect } from 'react';
import { soundController, SWITCH_PROFILES, MechanicalSwitchType } from '../utils/audio';
import { Volume2, VolumeX, Sparkles } from 'lucide-react';

interface MechanicalKeyboardProps {
  interactive?: boolean;
  compact?: boolean;
  className?: string;
  onKeyAction?: (key: string) => void;
}

export const MechanicalKeyboard: React.FC<MechanicalKeyboardProps> = ({
  interactive = true,
  className = '',
  onKeyAction
}) => {
  const [switchType, setSwitchType] = useState<MechanicalSwitchType>('panda');
  const [soundOn, setSoundOn] = useState(soundController.enabled);

  useEffect(() => {
    soundController.setSwitch(switchType);
  }, [switchType]);

  useEffect(() => {
    if (!interactive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      soundController.playKeyClick();
      if (onKeyAction) onKeyAction(e.key);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [interactive, onKeyAction]);

  const currentSwitchInfo = SWITCH_PROFILES.find(s => s.id === switchType) || SWITCH_PROFILES[3];

  return (
    <div
      className={`w-full bg-[#1C242F] border border-[#282F3A] rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs transition-colors ${className}`}
    >
      {/* Left: Active Switch Acoustic Identity */}
      <div className="flex items-center gap-2.5">
        <span
          className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
          style={{ backgroundColor: currentSwitchInfo.color }}
        />
        <div className="flex items-baseline gap-1.5 font-mono">
          <span className="font-semibold text-[#F0F3F4]">{currentSwitchInfo.name}</span>
          <span className="text-[#808080] text-[11px] hidden sm:inline">({currentSwitchInfo.category})</span>
        </div>
      </div>

      {/* Right: Switch Acoustic Profile Pills + Sound Toggle */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1 bg-[#111822] p-1 rounded-xl border border-[#282F3A]">
          {SWITCH_PROFILES.map(sw => {
            const isSelected = switchType === sw.id;
            return (
              <button
                key={sw.id}
                type="button"
                onClick={() => {
                  setSwitchType(sw.id);
                  soundController.setSwitch(sw.id);
                  soundController.playKeyClick(sw.id);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[#03519B] text-white font-semibold shadow-sm'
                    : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
                }`}
                title={`${sw.name}: ${sw.description}`}
              >
                {sw.category}
              </button>
            );
          })}
        </div>

        {/* Sound Mute/Unmute */}
        <button
          type="button"
          onClick={() => {
            const next = !soundOn;
            setSoundOn(next);
            soundController.enabled = next;
          }}
          className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${
            soundOn
              ? 'bg-[#22272E] text-[#39C0FA] border-[#39C0FA]/40 hover:border-[#39C0FA]'
              : 'bg-[#111822] text-[#808080] border-[#282F3A] hover:text-[#BABABA]'
          }`}
          title={soundOn ? 'Key sound active' : 'Sound muted'}
          aria-label={soundOn ? 'Key sound active' : 'Sound muted'}
        >
          {soundOn ? <Volume2 className="w-4 h-4 text-[#39C0FA]" /> : <VolumeX className="w-4 h-4 text-[#808080]" />}
        </button>
      </div>
    </div>
  );
};
