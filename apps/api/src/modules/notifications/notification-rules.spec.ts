import { isWithinQuietHours, isVerdictDropWindow } from './notification-rules';

describe('isWithinQuietHours', () => {
  it('detects a normal (non-wrapping) window', () => {
    expect(isWithinQuietHours('23:00', '22:00', '23:30')).toBe(true);
    expect(isWithinQuietHours('12:00', '22:00', '23:30')).toBe(false);
  });

  it('detects a midnight-wrapping window', () => {
    expect(isWithinQuietHours('23:30', '22:00', '08:00')).toBe(true);
    expect(isWithinQuietHours('03:00', '22:00', '08:00')).toBe(true);
    expect(isWithinQuietHours('12:00', '22:00', '08:00')).toBe(false);
  });
});

describe('isVerdictDropWindow', () => {
  it('fires on the matching weekday within the hour after the drop time', () => {
    expect(isVerdictDropWindow(4, '18:15', 4, '18:00')).toBe(true);
    expect(isVerdictDropWindow(4, '19:01', 4, '18:00')).toBe(false); // past the 1h window
    expect(isVerdictDropWindow(4, '17:59', 4, '18:00')).toBe(false); // before the slot
  });

  it('does not fire on a non-matching weekday', () => {
    expect(isVerdictDropWindow(3, '18:15', 4, '18:00')).toBe(false);
  });
});
