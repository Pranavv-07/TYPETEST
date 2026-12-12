export const AUTOMATION_BLOCKED_EVENT = 'typetest:automation-blocked';

export interface AutomationBlockedDetail {
  title: string;
  reason: string;
}

export function emitAutomationBlocked(
  reason: string,
  title = 'Automated Typing Extension Blocked'
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<AutomationBlockedDetail>(AUTOMATION_BLOCKED_EVENT, {
      detail: { title, reason },
    })
  );
}

export function isTypingArenaElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  return target.dataset.typingArena === 'true';
}

export function isTouchDeviceViewport(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return navigator.maxTouchPoints > 0 && window.innerWidth < 820;
}

/**
 * Behavioral detector for browser auto-typer extensions, macro tools, and DOM injection scripts.
 * Calibrated to catch synthetic/CDP/macro automation immediately while never flagging human typists.
 */
export class KeystrokeAutomationDetector {
  private lastTrustedKeyDownPerf = 0;
  private lastPrintablePerf = 0;
  private intervals: number[] = [];
  private activeKeyDownPerf = new Map<string, number>();
  private dwellTimes: number[] = [];
  private recentErrorCount = 0;
  private lastResetAt = 0;

  public reset(): void {
    this.lastTrustedKeyDownPerf = 0;
    this.lastPrintablePerf = 0;
    this.intervals = [];
    this.activeKeyDownPerf.clear();
    this.dwellTimes = [];
    this.recentErrorCount = 0;
    this.lastResetAt = performance.now();
  }

  public recordBackspace(): void {
    this.recentErrorCount += 1;
  }

  public hasRecentTrustedKeyDown(windowMs = 350): boolean {
    if (this.lastTrustedKeyDownPerf <= 0) return false;
    return performance.now() - this.lastTrustedKeyDownPerf <= windowMs;
  }

  public recordKeyDown(e: KeyboardEvent): string | null {
    if (!e.isTrusted) {
      return 'Error: Untrusted synthetic keystrokes from a browser extension or script were blocked.';
    }

    const now = performance.now();
    this.lastTrustedKeyDownPerf = now;

    if (e.key === 'Backspace') {
      this.recentErrorCount += 1;
      return null;
    }

    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'Escape'].includes(e.key)) {
      return null;
    }

    // Track physical key press start for dwell time analysis (skip OS key auto-repeat)
    if (!e.repeat && e.code && !this.activeKeyDownPerf.has(e.code)) {
      this.activeKeyDownPerf.set(e.code, now);
    }

    // Only measure inter-key cadence for printable single characters / space
    const isPrintable = e.key.length === 1;
    if (!isPrintable || e.ctrlKey || e.metaKey || e.altKey) {
      return null;
    }

    if (this.lastPrintablePerf > 0) {
      const delta = now - this.lastPrintablePerf;
      // Ignore long pauses (> 1.5s) by starting a fresh cadence window
      if (delta > 1500) {
        this.intervals = [];
        this.recentErrorCount = 0;
      } else {
        this.intervals.push(delta);
        if (this.intervals.length > 32) {
          this.intervals.shift();
        }
      }
    }
    this.lastPrintablePerf = now;

    // 1) Zero-delay macro burst: 6 consecutive characters all under 11ms (> 1,090 WPM)
    if (this.intervals.length >= 6) {
      const last6 = this.intervals.slice(-6);
      if (last6.every((dt) => dt < 11)) {
        this.reset();
        return 'Error: Automated high-speed macro/extension burst detected and blocked.';
      }
    }

    // 2) Robotic constant-interval timer: 18 consecutive keys with < 2.2ms jitter and no errors
    if (this.intervals.length >= 18 && this.recentErrorCount === 0) {
      const last18 = this.intervals.slice(-18);
      const mean = last18.reduce((sum, v) => sum + v, 0) / last18.length;
      const variance =
        last18.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / last18.length;
      const stddev = Math.sqrt(variance);
      if (mean < 160 && stddev < 2.2) {
        this.reset();
        return 'Error: Robotic uniform typing cadence from an auto-typer extension detected and blocked.';
      }
    }

    // 3) Sustained superhuman velocity: 24 consecutive keys averaging < 44ms (~272 WPM)
    if (this.intervals.length >= 24 && this.recentErrorCount <= 1) {
      const last24 = this.intervals.slice(-24);
      const mean = last24.reduce((sum, v) => sum + v, 0) / last24.length;
      if (mean < 44) {
        this.reset();
        return 'Error: Superhuman typing velocity (> 270 WPM) flagged as an automated extension.';
      }
    }

    return null;
  }

  public recordKeyUp(e: KeyboardEvent): string | null {
    if (!e.isTrusted) {
      return 'Error: Untrusted synthetic key release from an extension was blocked.';
    }

    if (!e.code || isTouchDeviceViewport()) return null;

    const downAt = this.activeKeyDownPerf.get(e.code);
    if (downAt === undefined) return null;
    this.activeKeyDownPerf.delete(e.code);

    // Only evaluate standard letter/digit/space keys where mechanical dwell exists
    const isStandardKey =
      e.code.startsWith('Key') || e.code.startsWith('Digit') || e.code === 'Space';
    if (!isStandardKey) return null;

    const dwellMs = performance.now() - downAt;
    if (dwellMs >= 0 && dwellMs < 1000) {
      this.dwellTimes.push(dwellMs);
      if (this.dwellTimes.length > 12) {
        this.dwellTimes.shift();
      }
    }

    // CDP / OS-level auto-typers emit keyDown + keyUp back-to-back in <= 2.5ms
    if (this.dwellTimes.length >= 10 && performance.now() - this.lastResetAt > 300) {
      const zeroDwellCount = this.dwellTimes.filter((d) => d <= 2.5).length;
      if (zeroDwellCount >= 8) {
        this.reset();
        return 'Error: Zero-dwell automated key injection from an extension/macro was detected and blocked.';
      }
    }

    return null;
  }
}
