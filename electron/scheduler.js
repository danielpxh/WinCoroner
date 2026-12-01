'use strict';

/**
 * Daily auto-run scheduler.
 *
 * Fires a callback once per day at the configured local time. Implemented with
 * a self-correcting timer (recomputed after every tick) so it stays accurate
 * across DST changes and long-running sessions, and also catches up if the app
 * was asleep/closed past the scheduled time.
 */
class Scheduler {
  constructor({ getSettings, onFire, onLog }) {
    this.getSettings = getSettings;
    this.onFire = onFire;
    this.onLog = onLog || (() => {});
    this.timer = null;
    this.nextFireAt = null;
  }

  _parseTime(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
    let h = 9;
    let min = 0;
    if (m) {
      h = Math.min(23, Math.max(0, parseInt(m[1], 10)));
      min = Math.min(59, Math.max(0, parseInt(m[2], 10)));
    }
    return { h, min };
  }

  /** Compute the next Date the scheduler should fire, based on settings + last run. */
  _computeNext() {
    const settings = this.getSettings();
    const { h, min } = this._parseTime(settings.autoRun && settings.autoRun.time);

    const now = new Date();
    const candidate = new Date(now);
    candidate.setHours(h, min, 0, 0);

    // If today's slot already passed, check whether we missed it entirely.
    if (candidate.getTime() <= now.getTime()) {
      const lastRun = settings.lastRunAt ? new Date(settings.lastRunAt) : null;
      const missedToday =
        !lastRun ||
        lastRun.getFullYear() !== now.getFullYear() ||
        lastRun.getMonth() !== now.getMonth() ||
        lastRun.getDate() !== now.getDate();

      if (missedToday) {
        // Catch up: fire shortly after startup so the user still gets today's run.
        return new Date(now.getTime() + 5000);
      }
      // Already ran today → schedule tomorrow.
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate;
  }

  start() {
    this.stop();
    const settings = this.getSettings();
    if (!settings.autoRun || !settings.autoRun.enabled) {
      this.nextFireAt = null;
      this.onLog('Auto-run disabled.');
      return;
    }

    const next = this._computeNext();
    this.nextFireAt = next;
    const delay = Math.max(1000, next.getTime() - Date.now());
    this.onLog(`Next auto-run scheduled for ${next.toLocaleString()}.`);

    // setTimeout caps at ~24.8 days; our delays are always < 24h so this is safe.
    this.timer = setTimeout(async () => {
      try {
        this.onLog('Auto-run triggered.');
        await this.onFire();
      } catch (err) {
        this.onLog('Auto-run failed: ' + (err && err.message ? err.message : String(err)));
      } finally {
        // Reschedule for the next day.
        this.start();
      }
    }, delay);
  }

  stop() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /** Re-read settings and recompute the schedule. */
  refresh() {
    this.start();
  }

  getNextFireAt() {
    return this.nextFireAt ? this.nextFireAt.toISOString() : null;
  }
}

module.exports = { Scheduler };
