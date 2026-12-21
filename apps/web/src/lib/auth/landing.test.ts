import { describe, expect, it } from 'vitest';
import { splitLocalePath } from './landing';

describe('splitLocalePath', () => {
  it('keeps query strings and discussion fragments', () => {
    expect(splitLocalePath('/en/articles/how-llms-work#discussion')).toEqual({
      pathname: '/articles/how-llms-work#discussion',
      locale: 'en',
    });
    expect(splitLocalePath('/en/admin/editorial?status=all')).toEqual({
      pathname: '/admin/editorial?status=all',
      locale: 'en',
    });
    expect(splitLocalePath('/en/articles/how-llms-work?page=2#discussion')).toEqual({
      pathname: '/articles/how-llms-work?page=2#discussion',
      locale: 'en',
    });
  });
});
