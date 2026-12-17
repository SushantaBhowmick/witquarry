import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

export type FieldError = {
  field: string;
  codes: string[];
};

export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: {
      enableImplicitConversion: false,
    },
    exceptionFactory: (errors: ValidationError[]) =>
      new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        fields: flattenValidationErrors(errors),
      }),
  });
}

export function flattenValidationErrors(
  errors: ValidationError[],
  parent = '',
): FieldError[] {
  const fields: FieldError[] = [];

  for (const error of errors) {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const codes = error.constraints ? Object.keys(error.constraints) : [];
    if (codes.length > 0) {
      fields.push({ field, codes });
    }
    if (error.children && error.children.length > 0) {
      fields.push(...flattenValidationErrors(error.children, field));
    }
  }

  return fields;
}
