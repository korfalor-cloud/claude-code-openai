/**
 * OpenAI Codex OAuth Authentication Module
 * 
 * Reverse-engineered from official OpenAI Codex CLI
 * Reference: https://github.com/openai/codex/issues/1023
 * Reference: https://github.com/EvanZhouDev/openai-oauth
 */

import * as http from 'http';
import * as crypto from 'crypto';
import * as child_process from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as readline from 'readline';

// OAuth Configuration - Exact values from official Codex CLI
const OAUTH_CONFIG = {
  clientId: process.env.OPENAI_CLIENT_ID || 'app_EMoamEEZ73f0CkXaXp7hrann',
  authorizationUrl: 'https://auth.openai.com/authorize',
  tokenUrl: 'https://auth.openai.com/oauth/token',
  scope: 'openid profile email offline_access',
  // Match official Codex CLI callback path
  callbackPath: '/auth/callback',
  // Use ephemeral port range like official CLI
  portRange: [1455, 1499] as [number, number]
};

// Token storage - matches official Codex format
interface StoredTokens {
  id_token?: string;
  access_token?: string;
  refresh_token?: string;
  account_id?: string;
}

interface AuthFile {
  OPENAI_API_KEY?: string;
  tokens?: StoredTokens;
  last_refresh?: string;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  id_token?: string;
  expires_in: number;
  token_type: string;
  scope?: string;
}

interface OAuthState {
  codeVerifier: string;
  codeChallenge: string;
  state: string;
  redirectUri: string;
  port: number;
}

/**
 * Generate PKCE code verifier and challenge (S256 method)
 */
function generatePKCE(): { verifier: string; challenge: string } {
  // Generate 32 random bytes, base64url encoded (43 characters)
  const verifier = crypto.randomBytes(32).toString('base64url');
  
  // SHA256 hash of verifier, base64url encoded
  const challenge = crypto
    .createHash('sha256')
    .update(verifier)
    .digest('base64url');
  
  return { verifier, challenge };
}

/**
 * Generate random state parameter
 */
function generateState(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Find an available port in the specified range
 */
async function findAvailablePort(startPort: number, endPort: number): Promise<number> {
  for (let port = startPort; port <= endPort; port++) {
    try {
      await new Promise<void>((resolve, reject) => {
        const server = http.createServer();
        server.once('error', (err: NodeJS.ErrnoException) => {
          if (err.code === 'EADDRINUSE') {
            reject(new Error('Port in use'));
          } else {
            reject(err);
          }
        });
        server.once('listening', () => {
          server.close();
          resolve();
        });
        server.listen(port);
      });
      return port;
    } catch {
      continue;
    }
  }
  throw new Error(`No available ports in range ${startPort}-${endPort}`);
}

/**
 * Get the path to auth.json (matches official Codex locations)
 */
function getAuthFilePath(): string {
  // Check environment variables first
  const envHome = process.env.CHATGPT_LOCAL_HOME || process.env.CODEX_HOME;
  if (envHome) {
    return path.join(envHome, 'auth.json');
  }
  
  // Default to ~/.codex/auth.json (official location)
  return path.join(os.homedir(), '.codex', 'auth.json');
}

/**
 * Load tokens from auth.json
 */
function loadAuthFile(): AuthFile | null {
  const authPath = getAuthFilePath();
  
  try {
    if (fs.existsSync(authPath)) {
      const content = fs.readFileSync(authPath, 'utf-8');
      return JSON.parse(content) as AuthFile;
    }
  } catch (error) {
    console.error(`Warning: Failed to read auth file: ${error}`);
  }
  
  return null;
}

/**
 * Save tokens to auth.json (matches official Codex format)
 */
function saveAuthFile(auth: AuthFile): void {
  const authPath = getAuthFilePath();
  const authDir = path.dirname(authPath);
  
  try {
    if (!fs.existsSync(authDir)) {
      fs.mkdirSync(authDir, { recursive: true });
    }
    
    fs.writeFileSync(authPath, JSON.stringify(auth, null, 2), {
      encoding: 'utf-8',
      mode: 0o600 // Secure permissions
    });
    
    console.log(`✅ Auth saved to: ${authPath}`);
  } catch (error) {
    console.error(`Failed to save auth file: ${error}`);
    throw error;
  }
}

/**
 * Parse JWT and extract claims
 */
function parseJwtClaims(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !parts[1]) {
      return null;
    }
    
    // Decode base64url payload
    const payload = Buffer.from(parts[1], 'base64url').toString('utf-8');
    return JSON.parse(payload) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Extract ChatGPT account ID from ID token
 */
function extractAccountId(idToken: string): string | undefined {
  const claims = parseJwtClaims(idToken);
  if (!claims) return undefined;
  
  // The account ID is in the custom claim
  const authClaim = claims['https://api.openai.com/auth'] as Record<string, unknown> | undefined;
  if (authClaim && typeof authClaim.chatgpt_account_id === 'string') {
    return authClaim.chatgpt_account_id;
  }
  
  return undefined;
}

/**
 * Open URL in default browser
 */
function openBrowser(url: string): void {
  const platform = process.platform;
  let command: string;
  let args: string[];
  
  if (platform === 'darwin') {
    command = 'open';
    args = [url];
  } else if (platform === 'win32') {
    command = 'cmd';
    args = ['/c', 'start', '', url];
  } else {
    command = 'xdg-open';
    args = [url];
  }
  
  try {
    child_process.spawn(command, args, {
      detached: true,
      stdio: 'ignore'
    }).unref();
  } catch (error) {
    console.error(`Failed to open browser: ${error}`);
  }
}

/**
 * Wait for user to press Enter
 */
async function waitForEnter(prompt: string): Promise<void> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  
  return new Promise<void>((resolve) => {
    rl.question(prompt, () => {
      rl.close();
      resolve();
    });
  });
}

/**
 * OpenAI Codex Authentication Manager
 */
export class OpenAICodexAuth {
  private oauthState: OAuthState | null = null;

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    const auth = loadAuthFile();
    if (!auth?.tokens?.access_token) {
      return false;
    }
    
    // Check if access token is expired
    const claims = parseJwtClaims(auth.tokens.access_token);
    if (claims?.exp && typeof claims.exp === 'number') {
      const expiresAt = claims.exp * 1000;
      const now = Date.now();
      const marginMs = 5 * 60 * 1000; // 5 minute margin
      
      if (expiresAt <= now + marginMs) {
        return false; // Token expired or about to expire
      }
    }
    
    return true;
  }

  /**
   * Login using OAuth 2.0 with PKCE
   */
  async login(): Promise<StoredTokens> {
    console.log('\n🔐 Starting OpenAI Codex OAuth login...\n');
    
    // Step 1: Generate PKCE challenge and state
    const { verifier, challenge } = generatePKCE();
    const state = generateState();
    
    // Step 2: Find available port
    const port = await findAvailablePort(OAUTH_CONFIG.portRange[0], OAUTH_CONFIG.portRange[1]);
    const redirectUri = `http://localhost:${port}${OAUTH_CONFIG.callbackPath}`;
    
    console.log(`📍 Using callback: ${redirectUri}`);
    
    // Store OAuth state
    this.oauthState = {
      codeVerifier: verifier,
      codeChallenge: challenge,
      state,
      redirectUri,
      port
    };
    
    // Step 3: Build authorization URL (exact format from official Codex CLI)
    const authUrl = new URL(OAUTH_CONFIG.authorizationUrl);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', OAUTH_CONFIG.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('scope', OAUTH_CONFIG.scope);
    authUrl.searchParams.set('code_challenge', challenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('state', state);
    // CRITICAL: This parameter is required for proper token generation
    authUrl.searchParams.set('id_token_add_organizations', 'true');
    
    const fullAuthUrl = authUrl.toString();
    
    console.log('\n🌐 Opening browser for authentication...');
    console.log('If the browser does not open, manually visit:');
    console.log(`\n${fullAuthUrl}\n`);
    
    // Step 4: Start callback server
    const authCode = await this.startCallbackServer(port, fullAuthUrl);
    
    // Step 5: Exchange code for tokens
    console.log('\n🔄 Exchanging authorization code for tokens...');
    const tokens = await this.exchangeCodeForTokens(authCode);
    
    // Step 6: Extract account ID and save
    const accountId = tokens.id_token ? extractAccountId(tokens.id_token) : undefined;
    
    const storedTokens: StoredTokens = {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      id_token: tokens.id_token,
      account_id: accountId
    };
    
    // Save to auth.json (official Codex format)
    saveAuthFile({
      tokens: storedTokens,
      last_refresh: new Date().toISOString()
    });
    
    console.log('\n✅ Authentication successful!\n');
    
    return storedTokens;
  }

  /**
   * Start local HTTP server to receive OAuth callback
   */
  private startCallbackServer(port: number, authUrl: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        server.close();
        reject(new Error('Authentication timeout (5 minutes). Please try again.'));
      }, 5 * 60 * 1000);
      
      const server = http.createServer((req, res) => {
        const reqUrl = new URL(req.url || '/', `http://localhost:${port}`);
        
        // Handle callback
        if (reqUrl.pathname === OAUTH_CONFIG.callbackPath) {
          const code = reqUrl.searchParams.get('code');
          const state = reqUrl.searchParams.get('state');
          const error = reqUrl.searchParams.get('error');
          const errorDesc = reqUrl.searchParams.get('error_description');
          
          if (error) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(`
              <!DOCTYPE html>
              <html>
              <head><title>Authentication Failed</title></head>
              <body style="font-family: system-ui; padding: 40px; text-align: center;">
                <h1 style="color: #e74c3c;">❌ Authentication Failed</h1>
                <p><strong>Error:</strong> ${error}</p>
                ${errorDesc ? `<p><strong>Description:</strong> ${errorDesc}</p>` : ''}
                <p>You can close this window and try again.</p>
              </body>
              </html>
            `);
            clearTimeout(timeout);
            server.close();
            reject(new Error(`OAuth error: ${error}${errorDesc ? ` - ${errorDesc}` : ''}`));
            return;
          }
          
          // Validate state
          if (!state || state !== this.oauthState?.state) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(`
              <!DOCTYPE html>
              <html>
              <head><title>Authentication Failed</title></head>
              <body style="font-family: system-ui; padding: 40px; text-align: center;">
                <h1 style="color: #e74c3c;">❌ Invalid State</h1>
                <p>Security validation failed. Please try again.</p>
              </body>
              </html>
            `);
            clearTimeout(timeout);
            server.close();
            reject(new Error('OAuth state mismatch - possible CSRF attack'));
            return;
          }
          
          if (!code) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(`
              <!DOCTYPE html>
              <html>
              <head><title>Authentication Failed</title></head>
              <body style="font-family: system-ui; padding: 40px; text-align: center;">
                <h1 style="color: #e74c3c;">❌ No Authorization Code</h1>
                <p>No authorization code received. Please try again.</p>
              </body>
              </html>
            `);
            clearTimeout(timeout);
            server.close();
            reject(new Error('No authorization code received'));
            return;
          }
          
          // Success!
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`
            <!DOCTYPE html>
            <html>
            <head><title>Authentication Successful</title></head>
            <body style="font-family: system-ui; padding: 40px; text-align: center;">
              <h1 style="color: #27ae60;">✅ Authentication Successful!</h1>
              <p>You have been authenticated successfully.</p>
              <p>You can close this window and return to the terminal.</p>
              <script>setTimeout(() => window.close(), 3000);</script>
            </body>
            </html>
          `);
          
          clearTimeout(timeout);
          server.close();
          resolve(code);
        } else {
          // 404 for other paths
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('Not Found');
        }
      });
      
      server.on('error', (err) => {
        clearTimeout(timeout);
        reject(new Error(`Failed to start callback server: ${err}`));
      });
      
      server.listen(port, '127.0.0.1', () => {
        console.log(`📡 Listening for callback on http://localhost:${port}${OAUTH_CONFIG.callbackPath}`);
        
        // Try to open browser
        openBrowser(authUrl);
      });
    });
  }

  /**
   * Exchange authorization code for tokens
   */
  private async exchangeCodeForTokens(code: string): Promise<TokenResponse> {
    if (!this.oauthState) {
      throw new Error('OAuth state not initialized');
    }
    
    const response = await fetch(OAUTH_CONFIG.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: this.oauthState.redirectUri,
        client_id: OAUTH_CONFIG.clientId,
        code_verifier: this.oauthState.codeVerifier
      })
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      let errorMsg = `Token exchange failed: ${response.status}`;
      
      try {
        const errorJson = JSON.parse(errorText);
        errorMsg += ` - ${errorJson.error || errorJson.error_description || errorText}`;
      } catch {
        errorMsg += ` - ${errorText}`;
      }
      
      throw new Error(errorMsg);
    }
    
    return response.json() as Promise<TokenResponse>;
  }

  /**
   * Refresh access token using refresh token
   */
  async refreshToken(): Promise<StoredTokens> {
    const auth = loadAuthFile();
    
    if (!auth?.tokens?.refresh_token) {
      throw new Error('No refresh token available. Please run `login` first.');
    }
    
    console.log('🔄 Refreshing access token...');
    
    const response = await fetch(OAUTH_CONFIG.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: auth.tokens.refresh_token,
        client_id: OAUTH_CONFIG.clientId,
        scope: OAUTH_CONFIG.scope
      })
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Token refresh failed: ${response.status} - ${errorText}`);
    }
    
    const tokens = await response.json() as TokenResponse;
    
    // Extract account ID
    const accountId = tokens.id_token ? extractAccountId(tokens.id_token) : auth.tokens.account_id;
    
    const storedTokens: StoredTokens = {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token || auth.tokens.refresh_token,
      id_token: tokens.id_token || auth.tokens.id_token,
      account_id: accountId
    };
    
    saveAuthFile({
      ...auth,
      tokens: storedTokens,
      last_refresh: new Date().toISOString()
    });
    
    console.log('✅ Token refreshed successfully');
    
    return storedTokens;
  }

  /**
   * Get valid access token (refresh if needed)
   */
  async getAccessToken(): Promise<string> {
    const auth = loadAuthFile();
    
    if (!auth?.tokens?.access_token) {
      throw new Error('Not authenticated. Please run `login` first.');
    }
    
    // Check if token needs refresh
    const claims = parseJwtClaims(auth.tokens.access_token);
    const needsRefresh = claims?.exp && typeof claims.exp === 'number'
      ? claims.exp * 1000 <= Date.now() + 5 * 60 * 1000
      : false;
    
    if (needsRefresh && auth.tokens.refresh_token) {
      const newTokens = await this.refreshToken();
      return newTokens.access_token!;
    }
    
    return auth.tokens.access_token;
  }

  /**
   * Get account ID for API requests
   */
  getAccountId(): string | undefined {
    const auth = loadAuthFile();
    return auth?.tokens?.account_id;
  }

  /**
   * Get authentication status
   */
  getStatus(): { authenticated: boolean; accountId?: string; expiresAt?: Date } {
    const auth = loadAuthFile();
    
    if (!auth?.tokens?.access_token) {
      return { authenticated: false };
    }
    
    const claims = parseJwtClaims(auth.tokens.access_token);
    const expiresAt = claims?.exp && typeof claims.exp === 'number'
      ? new Date(claims.exp * 1000)
      : undefined;
    
    return {
      authenticated: this.isAuthenticated(),
      accountId: auth.tokens.account_id,
      expiresAt
    };
  }

  /**
   * Logout and clear stored tokens
   */
  logout(): void {
    const authPath = getAuthFilePath();
    
    try {
      if (fs.existsSync(authPath)) {
        fs.unlinkSync(authPath);
      }
      console.log('✅ Logged out successfully');
    } catch (error) {
      console.error(`Failed to remove auth file: ${error}`);
    }
  }
}

export { OAUTH_CONFIG, StoredTokens, AuthFile, TokenResponse };
