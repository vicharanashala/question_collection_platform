import { isAnswerScoringEnabled } from './anveshan.constant';

describe('isAnswerScoringEnabled', () => {
  const originalEnv = { ...process.env };
  afterEach(() => {
    process.env = { ...originalEnv };
  });

  // Sets the environment variables the flag depends on.
  const given = (nodeEnv: string, flag?: string, anveshanEnabled = 'true') => {
    process.env.NODE_ENV = nodeEnv;
    process.env.IS_ENABLED_ANVESHAN = anveshanEnabled;
    if (flag === undefined) delete process.env.ANSWER_SCORING_ENABLED;
    else process.env.ANSWER_SCORING_ENABLED = flag;
  };

  it('is on only in production with IS_ENABLED_ANVESHAN=true and ANSWER_SCORING_ENABLED=true', () => {
    given('production', 'true', 'true');
    expect(isAnswerScoringEnabled()).toBe(true);
  });

  it.each([
    ['production', 'false', 'true'],
    ['production', undefined, 'true'],
    ['production', 'true', 'false'],
    ['staging', 'true', 'true'],
    ['development', 'true', 'true'],
  ])('is off for NODE_ENV=%s, ANSWER_SCORING_ENABLED=%s, IS_ENABLED_ANVESHAN=%s', (nodeEnv, flag, anveshanEnabled) => {
    given(nodeEnv, flag, anveshanEnabled);
    expect(isAnswerScoringEnabled()).toBe(false);
  });
});
