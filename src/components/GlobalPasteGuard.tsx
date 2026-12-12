import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { soundController } from '../utils/audio';
import {
  AUTOMATION_BLOCKED_EVENT,
  AutomationBlockedDetail,
  KeystrokeAutomationDetector,
  emitAutomationBlocked,
  isTouchDeviceViewport,
  isTypingArenaElement,
} from '../utils/antiAutomation';

interface GuardError {
  id: number;
  title: string;
  message: string;
}

export const GlobalPasteGuard: React.FC = () => {
  const { theme, soundEnabled } = useApp();
  const isLight = theme === 'light';
  const [errorAlert, setErrorAlert] = useState<GuardError | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTriggeredRef = useRef<number>(0);
  const detectorRef = useRef<KeystrokeAutomationDetector>(new KeystrokeAutomationDetector());

  const triggerError = useCallback(
    (title: string, message: string) => {
      const now = Date.now();
      // Avoid duplicate rapid fires when keydown + beforeinput/paste occur together
      if (now - lastTriggeredRef.current < 150) return;
      lastTriggeredRef.current = now;

      setErrorAlert({ id: now, title, message });

      if (soundEnabled) {
        try {
          soundController.playErrorSound();
        } catch {
          // Ignore audio context errors before user gesture
        }
      }

      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = setTimeout(() => {
        setErrorAlert(null);
      }, 4500);
    },
    [soundEnabled]
  );

  useEffect(() => {
    const detector = detectorRef.current;

    const handleAutomationEvent = (ev: Event) => {
      const custom = ev as CustomEvent<AutomationBlockedDetail>;
      if (custom.detail?.reason) {
        triggerError(
          custom.detail.title || 'Automated Typing Extension Blocked',
          custom.detail.reason
        );
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Block untrusted synthetic keyboard events from browser extensions / scripts
      if (!e.isTrusted) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const reason =
          'Error: Untrusted synthetic keystrokes from a browser extension or script are disabled.';
        triggerError('Extension Auto-Typing Blocked', reason);
        emitAutomationBlocked(reason, 'Extension Auto-Typing Blocked');
        return;
      }

      const keyLower = (e.key || '').toLowerCase();
      const isCmdOrCtrlPaste = (e.metaKey || e.ctrlKey) && (keyLower === 'v' || e.code === 'KeyV');
      const isShiftInsert = e.shiftKey && e.key === 'Insert';

      if (isCmdOrCtrlPaste || isShiftInsert) {
        e.preventDefault();
        triggerError(
          'Paste Action Blocked',
          'Error: Pasting (Ctrl+V / Cmd+V) is strictly disabled across this website.'
        );
        return;
      }

      // Run behavioral bot/extension detection on typing inputs
      if (isTypingArenaElement(e.target) || isTypingArenaElement(document.activeElement)) {
        const violationReason = detector.recordKeyDown(e);
        if (violationReason) {
          e.preventDefault();
          e.stopImmediatePropagation();
          triggerError('Automated Typing Extension Blocked', violationReason);
          emitAutomationBlocked(violationReason, 'Automated Typing Extension Blocked');
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (!e.isTrusted) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }

      if (isTypingArenaElement(e.target) || isTypingArenaElement(document.activeElement)) {
        const violationReason = detector.recordKeyUp(e);
        if (violationReason) {
          e.preventDefault();
          e.stopImmediatePropagation();
          triggerError('Automated Typing Extension Blocked', violationReason);
          emitAutomationBlocked(violationReason, 'Automated Typing Extension Blocked');
        }
      }
    };

    const handlePaste = (e: ClipboardEvent) => {
      e.preventDefault();
      triggerError(
        'Paste Action Blocked',
        'Error: Clipboard pasting is strictly disabled across this website.'
      );
    };

    const handleBeforeInput = (e: InputEvent) => {
      if (!e.isTrusted) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const reason =
          'Error: Synthetic text injection from an extension or script is disabled.';
        triggerError('Extension Auto-Typing Blocked', reason);
        emitAutomationBlocked(reason, 'Extension Auto-Typing Blocked');
        return;
      }

      if (
        e.inputType === 'insertFromPaste' ||
        e.inputType === 'insertFromPasteAsQuotation' ||
        e.inputType === 'insertFromDrop'
      ) {
        e.preventDefault();
        triggerError(
          'Paste Action Blocked',
          'Error: Pasting content is strictly disabled across this website.'
        );
        return;
      }

      // Guard typing arena inputs against direct extension text injection / multi-char bursts
      if (isTypingArenaElement(e.target) && !e.isComposing) {
        const isTextInsert =
          e.inputType === 'insertText' || e.inputType === 'insertReplacementText';
        if (isTextInsert) {
          const injectedLen = typeof e.data === 'string' ? e.data.length : 0;
          if (injectedLen > 1) {
            e.preventDefault();
            e.stopImmediatePropagation();
            const reason =
              'Error: Multi-character auto-fill or extension text injection is disabled.';
            triggerError('Automated Typing Extension Blocked', reason);
            emitAutomationBlocked(reason, 'Automated Typing Extension Blocked');
            return;
          }

          if (!isTouchDeviceViewport() && !detector.hasRecentTrustedKeyDown(350)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            const reason =
              'Error: Automated text insertion without physical keystrokes is disabled.';
            triggerError('Automated Typing Extension Blocked', reason);
            emitAutomationBlocked(reason, 'Automated Typing Extension Blocked');
            return;
          }
        }
      }
    };

    const handleInput = (e: Event) => {
      if (!e.isTrusted) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const reason =
          'Error: Direct input manipulation by a browser extension or script was blocked.';
        triggerError('Extension Auto-Typing Blocked', reason);
        emitAutomationBlocked(reason, 'Extension Auto-Typing Blocked');
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      triggerError(
        'Right-Click & Paste Disabled',
        'Error: Right-click menu and pasting are disabled everywhere on this website.'
      );
    };

    const handleDragStart = (e: DragEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLImageElement ||
        target?.tagName === 'IMG' ||
        Boolean(target?.closest('img'))
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        triggerError(
          'Image Action Blocked',
          'Error: Dragging or opening photos in another tab is disabled for data privacy.'
        );
      }
    };

    const handleAuxClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLImageElement ||
        target?.tagName === 'IMG' ||
        Boolean(target?.closest('img'))
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        triggerError(
          'Image Action Blocked',
          'Error: Opening photos in another tab is disabled for data privacy.'
        );
      }
    };

    const handleDrop = (e: DragEvent) => {
      // Allow intentional file uploads (e.g. Excel student roster import), block text/HTML drops
      const hasFiles = Boolean(e.dataTransfer?.files && e.dataTransfer.files.length > 0);
      if (!hasFiles) {
        e.preventDefault();
        triggerError(
          'Paste Action Blocked',
          'Error: Dragging and dropping text to paste is disabled across this website.'
        );
      }
    };

    window.addEventListener(AUTOMATION_BLOCKED_EVENT, handleAutomationEvent);
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });
    window.addEventListener('paste', handlePaste, { capture: true });
    window.addEventListener('beforeinput', handleBeforeInput as EventListener, { capture: true });
    window.addEventListener('input', handleInput, { capture: true });
    window.addEventListener('contextmenu', handleContextMenu, { capture: true });
    window.addEventListener('dragstart', handleDragStart, { capture: true });
    window.addEventListener('auxclick', handleAuxClick, { capture: true });
    window.addEventListener('drop', handleDrop, { capture: true });

    return () => {
      window.removeEventListener(AUTOMATION_BLOCKED_EVENT, handleAutomationEvent);
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
      window.removeEventListener('paste', handlePaste, { capture: true });
      window.removeEventListener('beforeinput', handleBeforeInput as EventListener, { capture: true });
      window.removeEventListener('input', handleInput, { capture: true });
      window.removeEventListener('contextmenu', handleContextMenu, { capture: true });
      window.removeEventListener('dragstart', handleDragStart, { capture: true });
      window.removeEventListener('auxclick', handleAuxClick, { capture: true });
      window.removeEventListener('drop', handleDrop, { capture: true });
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
    };
  }, [triggerError]);

  if (!errorAlert) return null;

  return (
    <div
      key={errorAlert.id}
      role="alert"
      aria-live="assertive"
      className="fixed top-20 left-1/2 -translate-x-1/2 z-[10000] w-[min(92vw,460px)] pointer-events-auto animate-in fade-in slide-in-from-top-3 duration-150"
    >
      <div
        className={`rounded-2xl border-2 px-4 py-3.5 flex items-start gap-3 shadow-xl ${
          isLight
            ? 'bg-white border-[#DC2626] text-[#0F172A] shadow-[0_12px_32px_rgba(220,38,38,0.18)]'
            : 'bg-[#1C242F] border-[#FF0003] text-[#F0F3F4] shadow-[0_12px_32px_rgba(0,0,0,0.65)]'
        }`}
      >
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
            isLight ? 'bg-red-50 text-[#DC2626]' : 'bg-[#FF0003]/15 text-[#FF5B5C]'
          }`}
        >
          <ShieldAlert className="w-5 h-5" />
        </div>

        <div className="flex-1 min-w-0">
          <div
            className={`text-xs font-bold tracking-wide uppercase ${
              isLight ? 'text-[#DC2626]' : 'text-[#FF5B5C]'
            }`}
          >
            {errorAlert.title}
          </div>
          <p className={`text-xs mt-0.5 leading-relaxed ${isLight ? 'text-[#475569]' : 'text-[#BABABA]'}`}>
            {errorAlert.message}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setErrorAlert(null)}
          aria-label="Dismiss error"
          className={`p-1 rounded-lg transition-colors cursor-pointer shrink-0 ${
            isLight
              ? 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
              : 'text-[#808080] hover:text-[#F0F3F4] hover:bg-[#22272E]'
          }`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
