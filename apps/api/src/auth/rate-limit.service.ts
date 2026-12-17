import { Injectable } from '@nestjs/common';
import { sha256 } from './crypto.js';
import { authError } from './http.js';

type Hit = {
  at: number;
};

/**
 * Fixed-window counter kept in this process only.
 * A restart clears it, and a second API instance would not share it.
 * That matches the current single-instance deployment. Do not treat it as
 * a global control once more than one process serves traffic.
 */
@Injectable()
export class RateLimitService {
  private readonly hits = new Map<string, Hit[]>();

  consume(
    bucket: string,
    identity: string,
    limit: number,
    windowSeconds: number,
  ): void {
    const key = `${bucket}:${sha256(identity).slice(0, 32)}`;
    const now = Date.now();
    const windowMs = windowSeconds * 1000;
    const recent = (this.hits.get(key) ?? []).filter(
      (hit) => now - hit.at < windowMs,
    );

    if (recent.length >= limit) {
      this.hits.set(key, recent);
      throw authError(429, 'RATE_LIMITED', 'Too many requests. Try again later.');
    }

    recent.push({ at: now });
    this.hits.set(key, recent);
    this.bound();
  }

  reset(): void {
    this.hits.clear();
  }

  private bound(): void {
    if (this.hits.size <= 10_000) {
      return;
    }

    const oldest = this.hits.keys().next().value;
    if (oldest) {
      this.hits.delete(oldest);
    }
  }
}
