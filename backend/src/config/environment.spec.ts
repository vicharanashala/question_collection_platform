import { isAnveshanEnabled } from './environment';

describe('isAnveshanEnabled', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('defaults to false when IS_ENABLED_ANVESHAN is unset or blank', () => {
    delete process.env.IS_ENABLED_ANVESHAN;
    expect(isAnveshanEnabled()).toBe(false);

    process.env.IS_ENABLED_ANVESHAN = '   ';
    expect(isAnveshanEnabled()).toBe(false);
  });

  it('parses true and false case-insensitively with whitespace trimmed', () => {
    process.env.IS_ENABLED_ANVESHAN = 'true';
    expect(isAnveshanEnabled()).toBe(true);

    process.env.IS_ENABLED_ANVESHAN = ' TRUE ';
    expect(isAnveshanEnabled()).toBe(true);

    process.env.IS_ENABLED_ANVESHAN = 'false';
    expect(isAnveshanEnabled()).toBe(false);

    process.env.IS_ENABLED_ANVESHAN = 'FALSE';
    expect(isAnveshanEnabled()).toBe(false);
  });

  it.each(['1', '0', 'yes', 'no', 'invalid'])('throws on invalid value "%s"', (val) => {
    process.env.IS_ENABLED_ANVESHAN = val;
    expect(() => isAnveshanEnabled()).toThrow(/Invalid IS_ENABLED_ANVESHAN value/);
  });
});
