import { Injectable } from '@nestjs/common';

@Injectable()
/**
 * Placeholder application service for baseline health/root behavior.
 */
export class AppService {
  getHello(): string {
    return 'Hello World!';
  }
}
