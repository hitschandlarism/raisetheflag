import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

interface StoredHash {
  salt: string;
  hash: string;
  createdAt: string;
}

interface TokenSession {
  expiresAt: number;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const AUTH_FILENAME = '.downloadables-auth.json';
const TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_WINDOW = 8;

function hashSecret(secret: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function safeEqualUtf8(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function safeEqualHex(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    if (bufA.length !== bufB.length || bufA.length === 0) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

export class DownloadablesAuth {
  private readonly authFilePath: string;
  private claimedHash: StoredHash | null = null;
  private readonly sessions = new Map<string, TokenSession>();
  private readonly rateBuckets = new Map<string, RateBucket>();

  constructor(customDataDir?: string) {
    const baseDir = path.resolve(customDataDir || process.env.DATA_DIR || path.join(process.cwd(), 'data'));
    fs.mkdirSync(baseDir, { recursive: true });
    const resolved = path.resolve(baseDir, AUTH_FILENAME);
    if (!resolved.startsWith(baseDir + path.sep)) {
      throw new Error('Auth file path escaped data directory');
    }
    this.authFilePath = resolved;
    this.loadClaimedHash();
  }

  private loadClaimedHash(): void {
    try {
      if (!fs.existsSync(this.authFilePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.authFilePath, 'utf8')) as Partial<StoredHash>;
      if (typeof raw.salt === 'string' && typeof raw.hash === 'string' && raw.salt && raw.hash) {
        this.claimedHash = {
          salt: raw.salt,
          hash: raw.hash,
          createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
        };
      }
    } catch {
      this.claimedHash = null;
    }
  }

  private getEnvKey(): string {
    return (process.env.DOWNLOADABLES_KEY || '').trim();
  }

  public getStatusSource(): 'env' | 'claimed' | 'unconfigured' {
    if (this.getEnvKey().length > 0) return 'env';
    if (this.claimedHash) return 'claimed';
    return 'unconfigured';
  }

  public isConfigured(): boolean {
    return this.getStatusSource() !== 'unconfigured';
  }

  public checkRateLimit(clientKey: string): boolean {
    const now = Date.now();
    const bucket = this.rateBuckets.get(clientKey);
    if (!bucket || now >= bucket.resetAt) {
      this.rateBuckets.set(clientKey, { count: 1, resetAt: now + RATE_WINDOW_MS });
      return true;
    }
    if (bucket.count >= MAX_ATTEMPTS_PER_WINDOW) {
      return false;
    }
    bucket.count += 1;
    return true;
  }

  public resetRateLimit(clientKey: string): void {
    this.rateBuckets.delete(clientKey);
  }

  public claimInitialKey(key: string): { ok: true; token: string } | { ok: false; error: string } {
    if (this.isConfigured()) {
      return { ok: false, error: 'Access key is already configured.' };
    }
    const clean = key.trim();
    if (clean.length < 8) {
      return { ok: false, error: 'Choose an access key with at least 8 characters.' };
    }
    if (clean.length > 128) {
      return { ok: false, error: 'Access key is too long.' };
    }

    const { salt, hash } = hashSecret(clean);
    const stored: StoredHash = {
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };

    const tmpPath = `${this.authFilePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(stored), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, this.authFilePath);
    this.claimedHash = stored;

    return { ok: true, token: this.issueToken() };
  }

  public verifyAndIssueToken(candidateKey: string): string | null {
    const clean = candidateKey.trim();
    if (!clean) return null;

    const envKey = this.getEnvKey();
    if (envKey.length > 0) {
      if (!safeEqualUtf8(clean, envKey)) return null;
      return this.issueToken();
    }

    if (!this.claimedHash) return null;
    const derived = hashSecret(clean, this.claimedHash.salt);
    if (!safeEqualHex(derived.hash, this.claimedHash.hash)) return null;
    return this.issueToken();
  }

  private issueToken(): string {
    this.pruneExpired();
    const token = crypto.randomBytes(32).toString('hex');
    this.sessions.set(token, { expiresAt: Date.now() + TOKEN_TTL_MS });
    return token;
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [token, session] of this.sessions.entries()) {
      if (now >= session.expiresAt) {
        this.sessions.delete(token);
      }
    }
  }

  public extractBearer(authHeader: string | undefined): string | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    return token.length >= 32 ? token : null;
  }

  public isTokenValid(token: string | null): boolean {
    if (!token) return false;
    const session = this.sessions.get(token);
    if (!session) return false;
    if (Date.now() >= session.expiresAt) {
      this.sessions.delete(token);
      return false;
    }
    return true;
  }

  public revokeToken(token: string | null): void {
    if (token) this.sessions.delete(token);
  }
}
