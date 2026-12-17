import { HttpException } from '@nestjs/common';

export function authError(
  status: number,
  code: string,
  message: string,
): HttpException {
  return new HttpException({ code, message }, status);
}

export function unauthorized(): HttpException {
  return authError(401, 'UNAUTHORIZED', 'Authentication is required');
}

export function invalidCredentials(): HttpException {
  return authError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
}
