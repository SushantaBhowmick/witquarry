import { ResponseEnvelope, shapeResponse } from './response.js';

describe('shapeResponse', () => {
  it('wraps a success body once', () => {
    expect(shapeResponse({ status: 'ok' }, 200, false)).toEqual({
      data: { status: 'ok' },
    });
  });

  it('adds metadata without wrapping an envelope again', () => {
    expect(
      shapeResponse(
        new ResponseEnvelope(
          { status: 'ok' },
          { page: 1, limit: 20, total: 1 },
        ),
        200,
        false,
      ),
    ).toEqual({
      data: { status: 'ok' },
      meta: { page: 1, limit: 20, total: 1 },
    });
  });

  it('leaves empty and raw responses untouched', () => {
    expect(shapeResponse(undefined, 204, false)).toBeUndefined();
    expect(shapeResponse({ status: 'ok' }, 302, false)).toEqual({
      status: 'ok',
    });
    expect(shapeResponse({ status: 'ok' }, 200, true)).toEqual({
      status: 'ok',
    });
  });
});
