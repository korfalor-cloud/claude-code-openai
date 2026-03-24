/**
 * OpenAI Codex API Client
 * 
 * Compatible with ChatGPT Plus/Pro subscriptions via OAuth
 * Uses the Codex backend API: https://chatgpt.com/backend-api/codex
 */

import { OpenAICodexAuth } from '../auth/openai-codex-auth.js';

// Type definitions for Claude Code compatibility
interface Message {
  role: 'user' | 'assistant' | 'system';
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

// API Configuration
const CODEX_API_BASE = 'https://chatgpt.com/backend-api/codex';

// Model mapping (Claude models -> GPT models)
const MODEL_MAP: Record<string, string> = {
  'claude-3-7-sonnet-20250219': 'gpt-4o',
  'claude-3-5-sonnet-20241022': 'gpt-4o',
  'claude-3-5-sonnet-20240620': 'gpt-4o',
  'claude-3-5-haiku-20241022': 'gpt-4o-mini',
  'claude-3-opus-20240229': 'o1',
  'claude-3-sonnet-20240229': 'gpt-4o',
  'claude-3-haiku-20240307': 'gpt-4o-mini'
};

/**
 * Transform content blocks to text for API
 */
function contentToText(content: string | ContentBlock[]): string {
  if (typeof content === 'string') {
    return content;
  }
  
  return content.map(block => {
    switch (block.type) {
      case 'text':
        return block.text || '';
      case 'tool_use':
        return `[TOOL_CALL: ${block.name}]\n${JSON.stringify(block.input, null, 2)}`;
      case 'tool_result':
        return `[TOOL_RESULT: ${block.tool_use_id}]\n${block.content || ''}`;
      default:
        return '';
    }
  }).join('\n\n');
}

/**
 * OpenAI Codex API Client
 */
export class OpenAIClient {
  private auth: OpenAICodexAuth;
  private baseUrl: string;

  constructor(auth: OpenAICodexAuth, baseUrl?: string) {
    this.auth = auth;
    this.baseUrl = baseUrl || CODEX_API_BASE;
  }

  /**
   * Create a message (Claude SDK compatible interface)
   */
  async createMessage(params: CreateMessageParams): Promise<CreateMessageResponse> {
    const accessToken = await this.auth.getAccessToken();
    const accountId = this.auth.getAccountId();
    
    // Transform to OpenAI format
    const messages = this.transformMessages(params);
    const model = MODEL_MAP[params.model] || params.model;
    
    // Build request body
    const requestBody: Record<string, unknown> = {
      model,
      messages,
      max_output_tokens: params.max_tokens,
      temperature: params.temperature ?? 0.7,
      stream: false
    };
    
    // Build headers
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'OpenAI-Beta': 'responses=experimental'
    };
    
    if (accountId) {
      headers['chatgpt-account-id'] = accountId;
    }
    
    // Make API request
    const response = await fetch(`${this.baseUrl}/responses`, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody)
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      let errorMsg = `OpenAI API error: ${response.status}`;
      
      try {
        const errorJson = JSON.parse(errorText);
        errorMsg += ` - ${errorJson.error?.message || errorJson.message || errorText}`;
      } catch {
        errorMsg += ` - ${errorText}`;
      }
      
      throw new Error(errorMsg);
    }
    
    // Parse response
    const responseData = await response.json() as Record<string, unknown>;
    
    return this.transformResponse(responseData, params.model);
  }

  /**
   * Transform messages from Claude format to OpenAI format
   */
  private transformMessages(params: CreateMessageParams): Array<{ role: string; content: string }> {
    const messages: Array<{ role: string; content: string }> = [];
    
    // Add system message if present
    if (params.system) {
      messages.push({
        role: 'system',
        content: this.adaptSystemPrompt(params.system)
      });
    }
    
    // Add conversation messages
    for (const msg of params.messages) {
      messages.push({
        role: msg.role,
        content: contentToText(msg.content)
      });
    }
    
    return messages;
  }

  /**
   * Adapt system prompt for OpenAI models
   */
  private adaptSystemPrompt(prompt: string): string {
    return `${prompt}

IMPORTANT INSTRUCTIONS:
- Be concise and direct in your responses
- Think step-by-step for complex tasks
- Use absolute file paths when mentioning files
- Follow the user's instructions precisely`;
  }

  /**
   * Transform OpenAI response to Claude format
   */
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
    
    // Map finish reason
    const finishReason = choice?.finish_reason as string;
    let stopReason: 'end_turn' | 'max_tokens' | 'stop_sequence' | 'tool_use' = 'end_turn';
    
    switch (finishReason) {
      case 'length':
        stopReason = 'max_tokens';
        break;
      case 'tool_calls':
        stopReason = 'tool_use';
        break;
      case 'stop':
        stopReason = 'end_turn';
        break;
    }
    
    // Extract usage
    const usage = openaiResponse.usage as { prompt_tokens?: number; completion_tokens?: number } | undefined;
    
    return {
      id: openaiResponse.id as string || `msg_${Date.now()}`,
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

export { Message, ContentBlock, Tool, CreateMessageParams, CreateMessageResponse, CODEX_API_BASE };
