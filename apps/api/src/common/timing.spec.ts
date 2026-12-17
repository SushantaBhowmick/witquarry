import { withTimeout } from './timing.js';

describe('withTimeout', () => {
  it('rejects when the operation does not finish in time', async () => {
    await expect(withTimeout(new Promise(() => undefined), 20)).rejects.toThrow(
      'TIMEOUT',
    );
  });
});
