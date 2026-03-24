/**
 * Claude Code OpenAI - Main Entry Point
 */

import { OpenAICodexAuth, TokenResponse } from './auth/openai-codex-auth.js';
import { 
  OpenAIClient, 
  Message, 
  ContentBlock, 
  Tool, 
  CreateMessageParams, 
  CreateMessageResponse 
} from './api/openai-client.js';

export interface Config {
  provider: 'openai_codex' | 'anthropic';
  model: string;
  temperature?: number;
  maxTokens?: number;
  verbose?: boolean;
  clientId?: string;
}

const DEFAULT_CONFIG: Config = {
  provider: 'openai_codex',
  model: 'claude-3-7-sonnet-20250219',
  temperature: 0.7,
  maxTokens: 4096,
  verbose: false
};

export class ClaudeCodeOpenAI {
  private config: Config;
  private auth: OpenAICodexAuth;
  private client: OpenAIClient;
  private initialized: boolean = false;

  constructor(config: Partial<Config> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.auth = new OpenAICodexAuth(
      this.config.clientId ? { clientId: this.config.clientId } : {}
    );
    this.client = new OpenAIClient(this.auth);
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;

    if (!this.auth.isAuthenticated()) {
      console.log('🔐 Authentication required. Starting OAuth flow...\n');
      await this.auth.login();
    }

    this.initialized = true;
  }

  isAuthenticated(): boolean {
    return this.auth.isAuthenticated();
  }

  async createMessage(params: CreateMessageParams): Promise<CreateMessageResponse> {
    await this.ensureInitialized();

    if (this.config.verbose) {
      console.log('📤 Sending request to OpenAI Codex...');
    }

    const startTime = Date.now();
    const response = await this.client.createMessage(params);
    const duration = Date.now() - startTime;

    if (this.config.verbose) {
      console.log(`📥 Response received in ${duration}ms`);
      console.log(`   Tokens: ${response.usage.input_tokens} in / ${response.usage.output_tokens} out`);
    }

    return response;
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  logout(): void {
    this.auth.logout();
    this.initialized = false;
    console.log('✅ Logged out successfully\n');
  }

  getStatus(): { authenticated: boolean; provider: string; model: string; expiresAt?: Date } {
    const status = this.auth.getStatus();
    return {
      authenticated: status.authenticated,
      provider: this.config.provider,
      model: this.config.model,
      expiresAt: status.expiresAt
    };
  }

  setConfig(config: Partial<Config>): void {
    this.config = { ...this.config, ...config };
  }

  getConfig(): Config {
    return { ...this.config };
  }
}

let defaultInstance: ClaudeCodeOpenAI | null = null;

export function getClient(config?: Partial<Config>): ClaudeCodeOpenAI {
  if (!defaultInstance) {
    defaultInstance = new ClaudeCodeOpenAI(config);
  }
  return defaultInstance;
}

export function resetClient(): void {
  defaultInstance = null;
}

export { OpenAICodexAuth, TokenResponse };
export { OpenAIClient };
export type { Message, ContentBlock, Tool, CreateMessageParams, CreateMessageResponse };
