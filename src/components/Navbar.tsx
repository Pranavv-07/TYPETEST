import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  Volume2,
  VolumeX,
  LogOut,
  ChevronDown,
  Keyboard,
  PlaySquare,
  Sparkles,
  Users,
  Trophy,
  GraduationCap,
  CheckCircle2,
} from 'lucide-react';
import { StudentAvatar } from './StudentAvatar';
import { PlatformModuleKey } from '../types';

export type AppView = 'arena' | 'tests' | 'trainer' | 'student' | 'admin' | 'login' | 'multiplayer' | 'academy' | 'leaderboard' | 'verify';

interface NavbarProps {
  currentView: AppView;
  setCurrentView: (view: AppView) => void;
  onOpenLoginModal?: () => void;
  onOpenVerificationModal?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  setCurrentView,
  onOpenLoginModal,
  onOpenVerificationModal
}) => {
  const { currentUser, soundEnabled, setSoundEnabled, logout, isModuleDisabled, theme } = useApp();
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setProfileDropdownOpen(false);
    setCurrentView('arena');
  };

  const navItems: { id: PlatformModuleKey; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'arena', label: 'Practice', icon: PlaySquare },
    { id: 'tests', label: 'Tests', icon: Sparkles },
    { id: 'multiplayer', label: 'Multiplayer', icon: Users },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { id: 'academy', label: 'Academy', icon: GraduationCap },
    { id: 'verify', label: 'Verify', icon: CheckCircle2 }
  ];

  return (
    <header className={`sticky top-0 z-40 border-b transition-colors duration-200 ${
      theme === 'light'
        ? 'bg-white border-[#E2E8F0] text-[#0F172A]'
        : 'bg-[#101214] border-[#282F3A] text-[#F0F3F4]'
    }`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand & Navigation */}
        <div className="flex items-center gap-7">
          <button
            type="button"
            onClick={() => setCurrentView('arena')}
            className="text-left cursor-pointer select-none shrink-0 flex items-center gap-2.5"
          >
            <div className="w-9 h-9 rounded-xl bg-[#1C242F] border border-[#282F3A] flex items-center justify-center text-[#39C0FA] shrink-0">
              <Keyboard className="w-5 h-5" />
            </div>
            <span className="font-bold text-xl tracking-tight leading-none">
              <span className="text-[#F0F3F4]">TYPE</span>
              <span className="text-[#39C0FA]">TEST</span>
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-5 text-sm font-medium">
            {navItems.map(item => {
              const isActive = currentView === item.id;
              const isAcademy = item.id === 'academy';
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => setCurrentView(item.id)}
                  className={`flex items-center gap-1.5 py-1.5 transition-colors cursor-pointer border-b-2 whitespace-nowrap shrink-0 ${
                    isAcademy
                      ? isActive
                        ? 'border-[#39C0FA] text-[#F47025] font-medium'
                        : 'border-transparent text-[#F47025] hover:text-[#FF8F3C]'
                      : isActive
                      ? 'border-[#39C0FA] text-[#39C0FA] font-medium'
                      : 'border-transparent text-[#BABABA] hover:text-[#F0F3F4]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isAcademy ? 'text-[#F47025]' : isActive ? 'text-[#39C0FA]' : 'text-[#808080]'}`} />
                  <span>{item.label}</span>
                  {isModuleDisabled(item.id) && (
                    <span className="text-xs font-medium px-1.5 py-0.5 rounded bg-[#FF8F3C]/15 text-[#FF8F3C] border border-[#FF8F3C]/30">
                      Paused
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Section: Sound Toggle & Auth / Profile */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-2 rounded-lg bg-[#1C242F] hover:bg-[#22272E] text-[#BABABA] hover:text-[#F0F3F4] border border-[#282F3A] transition-colors cursor-pointer"
            title={soundEnabled ? 'Mute key audio' : 'Enable key audio'}
            aria-label={soundEnabled ? 'Mute key audio' : 'Enable key audio'}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[#39C0FA]" />
            ) : (
              <VolumeX className="w-4 h-4 text-[#808080]" />
            )}
          </button>

          {!currentUser ? (
            <button
              onClick={() => {
                if (onOpenLoginModal) onOpenLoginModal();
                else setCurrentView('login');
              }}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#03519B] hover:bg-[#0464BC] text-white transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              Sign in
            </button>
          ) : (
            <div className="relative">
              <button
                onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1C242F] hover:bg-[#22272E] border border-[#282F3A] text-xs font-medium transition-all cursor-pointer"
              >
                {currentUser.role === 'student' ? (
                  <StudentAvatar
                    rollNo={currentUser.rollNo || currentUser.username}
                    name={currentUser.name}
                    avatarUrl={currentUser.avatarUrl}
                    size="xs"
                    rounded="rounded-lg"
                    border={false}
                  />
                ) : (
                  <div className="w-6 h-6 rounded-lg bg-[#03519B]/25 text-[#39C0FA] flex items-center justify-center font-semibold text-xs">
                    {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : 'U'}
                  </div>
                )}
                <div className="text-left hidden sm:block">
                  <div className="text-xs font-semibold text-[#F0F3F4] max-w-[120px] truncate">
                    {currentUser.name}
                  </div>
                  <div className="text-xs text-[#808080] capitalize">
                    {currentUser.role}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#BABABA]" />
              </button>

              {profileDropdownOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-[#1C242F] border border-[#282F3A] rounded-xl py-2 z-50">
                  <div className="px-4 py-2 border-b border-[#282F3A]">
                    <p className="text-xs font-semibold text-[#F0F3F4] truncate">{currentUser.name}</p>
                    <p className="text-xs text-[#BABABA] font-mono truncate">{currentUser.email || currentUser.username}</p>
                  </div>

                  <div className="py-1">
                    <button
                      onClick={() => {
                        setCurrentView('student');
                        setProfileDropdownOpen(false);
                      }}
                      className="w-full px-4 py-2 text-left text-xs text-[#BABABA] hover:text-[#39C0FA] hover:bg-[#22272E]"
                    >
                      My Tests &amp; History
                    </button>

                    {currentUser.role === 'trainer' && (
                      <button
                        onClick={() => {
                          setCurrentView('trainer');
                          setProfileDropdownOpen(false);
                        }}
                        className="w-full px-4 py-2 text-left text-xs text-[#BABABA] hover:text-[#39C0FA] hover:bg-[#22272E]"
                      >
                        Trainer Organization
                      </button>
                    )}

                    {currentUser.role === 'admin' && (
                      <button
                        onClick={() => {
                          setCurrentView('admin');
                          setProfileDropdownOpen(false);
                        }}
                        className="w-full px-4 py-2 text-left text-xs text-[#BABABA] hover:text-[#39C0FA] hover:bg-[#22272E]"
                      >
                        Admin Console
                      </button>
                    )}

                    {onOpenVerificationModal && (
                      <button
                        onClick={() => {
                          onOpenVerificationModal();
                          setProfileDropdownOpen(false);
                        }}
                        className="w-full px-4 py-2 text-left text-xs text-[#BABABA] hover:text-[#39C0FA] hover:bg-[#22272E]"
                      >
                        Verify Certificate
                      </button>
                    )}
                  </div>

                  <div className="border-t border-[#282F3A] pt-1 mt-1">
                    <button
                      onClick={handleLogout}
                      className="w-full px-4 py-2 text-left text-xs text-rose-400 hover:bg-rose-500/10 flex items-center gap-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
