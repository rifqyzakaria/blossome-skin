import { describe, expect, it } from 'vitest';
import { ThemeConfigSchema } from '@/lib/schemas';
import {
  normalizeHexColor,
  resolveAccessibleInk,
  resolveThemeCssVars,
} from '@/lib/utils/theme-colors';

describe('Flexible Theme & Accessible Color Engine', () => {
  it('accepts legacy theme configs and expanded custom/surface configs while rejecting invalid hex', () => {
    const legacy = ThemeConfigSchema.parse({ mode: 'light', accent: 'champagne' });
    expect(legacy.mode).toBe('light');
    expect(legacy.accent).toBe('champagne');

    const custom = ThemeConfigSchema.parse({
      mode: 'dark',
      accent: 'custom',
      custom_accent: '#2563EB',
      surface: 'cool',
    });
    expect(custom.accent).toBe('custom');
    expect(custom.custom_accent).toBe('#2563EB');
    expect(custom.surface).toBe('cool');

    expect(() =>
      ThemeConfigSchema.parse({
        mode: 'light',
        accent: 'custom',
        custom_accent: 'not-a-hex',
      }),
    ).toThrow();
  });

  it('normalizes hex colors and derives WCAG contrast-safe ink colors automatically', () => {
    expect(normalizeHexColor('#abc')).toBe('#AABBCC');
    expect(normalizeHexColor('0f766e')).toBe('#0F766E');
    expect(normalizeHexColor('xyz')).toBeNull();

    // Bright accent -> dark ink
    expect(resolveAccessibleInk('#F5D061')).toBe('#141517');
    // Deep navy accent -> light ink
    expect(resolveAccessibleInk('#1E3A5F')).toBe('#FAF8F5');
  });

  it('generates complete CSS variable sets across surface tones and custom accents', () => {
    const warmVars = resolveThemeCssVars({
      mode: 'light',
      accent: 'ocean',
      surface: 'warm',
    });
    const pureVars = resolveThemeCssVars({
      mode: 'light',
      accent: 'ocean',
      surface: 'pure',
    });
    const coolDarkVars = resolveThemeCssVars({
      mode: 'dark',
      accent: 'custom',
      custom_accent: '#1D4ED8',
      surface: 'cool',
    });

    expect(warmVars['--bg-canvas']).not.toBe(pureVars['--bg-canvas']);
    expect(coolDarkVars['--accent-primary']).toBe('#1D4ED8');
    expect(coolDarkVars['--accent-soft']).toContain('rgba(29, 78, 216,');
    expect(coolDarkVars['--accent-ink']).toBe('#FAF8F5');
    expect(coolDarkVars['--accent-hover']).toMatch(/^#[0-9A-F]{6}$/);
  });
});
