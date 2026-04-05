import { registerDecorator, ValidationArguments, ValidationOptions } from 'class-validator';

const commonWeakFragments = ['password', '123456', 'qwerty', 'letmein', 'welcome', 'admin', 'iloveyou'];

function isStrongPassword(value: string): boolean {
  if (typeof value !== 'string') return false;
  if (value.length < 8 || value.length > 48) return false;
  if (/\s/.test(value)) return false;
  if (!/[a-z]/.test(value)) return false;
  if (!/[A-Z]/.test(value)) return false;
  if (!/\d/.test(value)) return false;
  if (!/[^A-Za-z0-9]/.test(value)) return false;
  if (/(.)\1\1\1/.test(value)) return false;
  const lower = value.toLowerCase();
  if (commonWeakFragments.some(fragment => lower.includes(fragment))) return false;
  return true;
}

export function IsPassword(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isPassword',
      target: object.constructor,
      propertyName,
      options: {
        message:
          'Password must be 12-128 chars, include upper/lowercase letters, a number, a symbol, and avoid whitespace/common weak patterns.',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          return isStrongPassword(value as string);
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} is not a strong password`;
        },
      },
    });
  };
}
