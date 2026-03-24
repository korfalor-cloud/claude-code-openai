/**
 * OpenAI Codex OAuth Authentication Module
 * 
 * This module implements the OAuth 2.0 with PKCE flow for OpenAI Codex,
 * allowing users to authenticate with their ChatGPT subscription.
 */

import * as http from 'http';
import * as crypto from 'crypto';
import * as child_process from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

// OAuth Configuration
interface OAuthConfig {
  clientId: string;
  authorizationUrl: string;
  tokenUrl: string;
  redirectPort: number;
  scope: string;
}

// Token Response
interface TokenResponse {
  access_token: string;
  refresh_token: string;
  id_token?: string;
  expires_in: number;
  expires_at?: number;
  token_type: string;
  scope?: string;
  account_id?: string;
}

// Default Configuration - Using official OpenAI Codex OAuth settings
// Reference: https://github.com/EvanZhouDev/openai-oauth
const DEFAULT_CONFIG: OAuthConfig = {
  clientId: process.env.OPENAI_CLIENT_ID || 'app_EMoamEEZ73f0CkXaXp7hrann',
  authorizationUrl: 'https://auth.openai.com/authorize',
  tokenUrl: 'https://auth.openai.com/oauth/token',
  redirectPort: 8765,
  scope: 'openid profile email offline_access'
};

// Token storage path
function getTokenStoragePath(): string {
  const configDir = path.join(os.homedir(), '.claude-code-openai');
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }
  return path.join(configDir, 'tokens.json');
}

// Generate PKCE code verifier and challenge
async function generatePKCE(): Promise<{ verifier: string; challenge: string }> {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto
    .createHash('sha256')
    .update(verifier)
    .digest('base64url');
  return { verifier, challenge };
}

/**
 * OpenAI Codex Authentication Manager
 */
export class OpenAICodexAuth {
  private config: OAuthConfig;
  private tokens: TokenResponse | null = null;
  private pkceVerifier: string | null = null;
  private state: string | null = null;

  constructor(config: Partial<OAuthConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.loadTokens();
  }

  private loadTokens(): void {
    try {
      const tokenPath = getTokenStoragePath();
      if (fs.existsSync(tokenPath)) {
        const data = fs.readFileSync(tokenPath, 'utf-8');
        this.tokens = JSON.parse(data);
      }
    } catch {
      this.tokens = null;
    }
  }

  private saveTokens(): void {
    try {
      const tokenPath = getTokenStoragePath();
      fs.writeFileSync(tokenPath, JSON.stringify(this.tokens, null, 2), { mode: 0o600 });
    } catch (error) {
      console.error('Failed to save tokens:', error);
    }
  }

  isAuthenticated(): boolean {
    return this.tokens !== null && 
           this.tokens.access_token !== undefined &&
           (this.tokens.expires_at === undefined || this.tokens.expires_at > Date.now());
  }

  async login(): Promise<TokenResponse> {
    const { verifier, challenge } = await generatePKCE();
    this.pkceVerifier = verifier;
    this.state = crypto.randomBytes(16).toString('hex');

    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: `http://localhost:${this.config.redirectPort}/callback`,
      response_type: 'code',
      scope: this.config.scope,
      state: this.state,
      code_challenge: challenge,
      code_challenge_method: 'S256'
    });

    const authUrl = `${this.config.authorizationUrl}?${params}`;

    console.log('\n🔐 Initiating OpenAI Codex OAuth login...\n');
    console.log('A browser window will open for authentication.');
    console.log(`If it doesn't open automatically, visit:\n${authUrl}\n`);

    const authCode = await this.startCallbackServer(authUrl);
    const tokens = await this.exchangeCodeForTokens(authCode);
    
    this.tokens = {
      ...tokens,
      expires_at: Date.now() + (tokens.expires_in * 1000)
    };
    
    this.saveTokens();
    console.log('\n✅ Authentication successful!\n');
    
    return this.tokens;
  }

  private startCallbackServer(authUrl: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const url = new URL(req.url || '', `http://localhost:${this.config.redirectPort}`);
        
        if (url.pathname === '/callback') {
          const code = url.searchParams.get('code');
          const state = url.searchParams.get('state');
          const error = url.searchParams.get('error');

          if (error) {
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end(`<h1>Authentication Failed</h1><p>${error}</p>`);
            server.close();
            reject(new Error(`OAuth error: ${error}`));
            return;
          }

          if (state !== this.state) {
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end('<h1>Authentication Failed</h1><p>Invalid state parameter</p>');
            server.close();
            reject(new Error('State mismatch'));
            return;
          }

          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(`
            <h1>✅ Authentication Successful!</h1>
            <p>You can close this window and return to the terminal.</p>
          `);
          server.close();
          resolve(code || '');
        } else {
          res.writeHead(404);
          res.end('Not found');
        }
      });

      server.listen(this.config.redirectPort, () => {
        const platform = process.platform;
        let command: string;
        
        if (platform === 'darwin') {
          command = 'open';
        } else if (platform === 'win32') {
          command = 'start';
        } else {
          command = 'xdg-open';
        }

        child_process.spawn(command, [authUrl], { 
          detached: true, 
          stdio: 'ignore'
        }).on('error', () => {
          console.log('\nPlease open this URL manually in your browser.');
        });
      });

      setTimeout(() => {
        server.close();
        reject(new Error('Authentication timeout (5 minutes)'));
      }, 300000);
    });
  }

  private async exchangeCodeForTokens(code: string): Promise<TokenResponse> {
    const response = await fetch(this.config.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code,
        redirect_uri: `http://localhost:${this.config.redirectPort}/callback`,
        client_id: this.config.clientId,
        code_verifier: this.pkceVerifier || ''
      })
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Token exchange failed: ${response.status} - ${error}`);
    }

    return response.json() as Promise<TokenResponse>;
  }

  async refreshTokens(): Promise<TokenResponse> {
    if (!this.tokens?.refresh_token) {
      throw new Error('No refresh token available');
    }

    console.log('🔄 Refreshing access token...');

    const response = await fetch(this.config.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: this.tokens.refresh_token,
        client_id: this.config.clientId,
        scope: this.config.scope
      })
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Token refresh failed: ${response.status} - ${error}`);
    }

    const newTokens = await response.json() as TokenResponse;
    this.tokens = {
      ...this.tokens,
      ...newTokens,
      expires_at: Date.now() + (newTokens.expires_in * 1000)
    };
    
    this.saveTokens();
    return this.tokens!;
  }

  async getAccessToken(): Promise<string> {
    if (!this.tokens) {
      throw new Error('Not authenticated. Run login() first.');
    }

    const needsRefresh = this.tokens.expires_at && 
                         Date.now() > this.tokens.expires_at - 300000;

    if (needsRefresh) {
      await this.refreshTokens();
    }

    return this.tokens.access_token;
  }

  logout(): void {
    this.tokens = null;
    const tokenPath = getTokenStoragePath();
    if (fs.existsSync(tokenPath)) {
      fs.unlinkSync(tokenPath);
    }
    console.log('✅ Logged out successfully');
  }

  getStatus(): { authenticated: boolean; expiresAt?: Date } {
    if (!this.tokens) {
      return { authenticated: false };
    }

    return {
      authenticated: this.isAuthenticated(),
      expiresAt: this.tokens.expires_at ? new Date(this.tokens.expires_at) : undefined
    };
  }

  /**
   * Extract account ID from ID token or stored tokens
   * The account ID is required for ChatGPT Codex API calls
   */
  getAccountId(): string | undefined {
    if (this.tokens?.account_id) {
      return this.tokens.account_id;
    }
    
    // Try to extract from ID token
    if (this.tokens?.id_token) {
      try {
        const claims = this.parseJwtClaims(this.tokens.id_token);
        const authClaim = claims?.['https://api.openai.com/auth'] as Record<string, unknown> | undefined;
        if (authClaim?.chatgpt_account_id) {
          return authClaim.chatgpt_account_id as string;
        }
      } catch {
        // Ignore parsing errors
      }
    }
    
    return undefined;
  }

  private parseJwtClaims(token: string): Record<string, unknown> | undefined {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return undefined;
      
      const payload = Buffer.from(parts[1]!, 'base64url').toString('utf-8');
      return JSON.parse(payload) as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }
}

export { OAuthConfig, TokenResponse };
