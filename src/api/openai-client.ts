/**
 * OpenAI API Client for Claude Code Compatibility
 * 
 * This module provides an API client that mimics the Anthropic SDK interface
 * while using OpenAI's API under the hood.
 */

import { OpenAICodexAuth } from '../auth/openai-codex-auth.js';

// Type definitions
interface Message {
  role: 'user' | 'assistant';
  content: string | ContentBlock[];
}

interface ContentBlock {
  type: 'text' | 'tool_use' | 'tool_result';
  text?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: string;
  is_error?: boolean;
}

interface Tool {
  name: string;
  description: string;
  input_schema: {
    type: 'object';
    properties: Record<string, {
      type: string;
      description?: string;
      enum?: string[];
    }>;
    required?: string[];
  };
}

interface CreateMessageParams {
  model: string;
  max_tokens: number;
  system?: string;
  messages: Message[];
  tools?: Tool[];
  temperature?: number;
}

interface CreateMessageResponse {
  id: string;
  type: 'message';
  role: 'assistant';
  content: ContentBlock[];
  model: string;
  stop_reason: 'end_turn' | 'max_tokens' | 'stop_sequence' | 'tool_use';
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
}

// Model mapping
const MODEL_MAP: Record<string, string> = {
  'claude-3-7-sonnet-20250219': 'gpt-4-turbo',
  'claude-3-5-sonnet-20241022': 'gpt-4-turbo',
  'claude-3-5-sonnet-20240620': 'gpt-4-turbo',
  'claude-3-5-haiku-20241022': 'gpt-3.5-turbo',
  'claude-3-opus-20240229': 'gpt-4o',
  'claude-3-sonnet-20240229': 'gpt-4-turbo',
  'claude-3-haiku-20240307': 'gpt-3.5-turbo'
};

function transformContent(content: string | ContentBlock[]): string {
  if (typeof content === 'string') return content;
  
  return content.map(block => {
    if (block.type === 'text') return block.text || '';
    if (block.type === 'tool_use') {
      return `[TOOL: ${block.name}]\n${JSON.stringify(block.input, null, 2)}`;
    }
    if (block.type === 'tool_result') {
      return `[RESULT]\n${block.content || ''}`;
    }
    return '';
  }).join('\n\n');
}

export class OpenAIClient {
  private auth: OpenAICodexAuth;
  // Use ChatGPT Codex backend API for subscription-based access
  private baseUrl: string = 'https://chatgpt.com/backend-api/codex';

  constructor(auth: OpenAICodexAuth) {
    this.auth = auth;
  }

  async createMessage(params: CreateMessageParams): Promise<CreateMessageResponse> {
    const accessToken = await this.auth.getAccessToken();
    const accountId = this.auth.getAccountId();
    const openaiParams = this.transformParams(params);
    
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'OpenAI-Beta': 'responses=experimental'
    };
    
    if (accountId) {
      headers['chatgpt-account-id'] = accountId;
    }

    const response = await fetch(`${this.baseUrl}/responses`, {
      method: 'POST',
      headers,
      body: JSON.stringify(openaiParams)
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`OpenAI API error: ${response.status} - ${error}`);
    }

    const openaiResponse = await response.json() as Record<string, unknown>;
    return this.transformResponse(openaiResponse, params.model);
  }

  private transformParams(params: CreateMessageParams): Record<string, unknown> {
    const messages: Array<{ role: string; content: string }> = [];
    
    if (params.system) {
      messages.push({
        role: 'system',
        content: this.adaptSystemPrompt(params.system)
      });
    }

    for (const msg of params.messages) {
      messages.push({
        role: msg.role,
        content: transformContent(msg.content)
      });
    }

    const model = MODEL_MAP[params.model] || params.model;

    return {
      model,
      messages,
      temperature: params.temperature ?? 0.7,
      max_tokens: params.max_tokens,
      stream: false
    };
  }

  private adaptSystemPrompt(systemPrompt: string): string {
    return systemPrompt + `

IMPORTANT: Be concise and direct. Think step-by-step for complex tasks. Use absolute file paths when mentioning files.`;
  }

  private transformResponse(
    openaiResponse: Record<string, unknown>,
    originalModel: string
  ): CreateMessageResponse {
    const choices = openaiResponse.choices as Array<Record<string, unknown>> | undefined;
    const choice = choices?.[0];
    const message = choice?.message as Record<string, unknown> | undefined;
    
    const content: ContentBlock[] = [];

    if (message?.content) {
      content.push({
        type: 'text',
        text: message.content as string
      });
    }

    const finishReason = choice?.finish_reason as string;
    let stopReason: 'end_turn' | 'max_tokens' | 'stop_sequence' | 'tool_use' = 'end_turn';
    if (finishReason === 'length') {
      stopReason = 'max_tokens';
    }

    const usage = openaiResponse.usage as { prompt_tokens: number; completion_tokens: number } | undefined;

    return {
      id: openaiResponse.id as string,
      type: 'message',
      role: 'assistant',
      content,
      model: originalModel,
      stop_reason: stopReason,
      usage: {
        input_tokens: usage?.prompt_tokens || 0,
        output_tokens: usage?.completion_tokens || 0
      }
    };
  }
}

export { Message, ContentBlock, Tool, CreateMessageParams, CreateMessageResponse };
