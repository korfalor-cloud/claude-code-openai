/**
 * Tool Format Adapter
 * 
 * Converts between Claude's XML-style tool definitions/calls and
 * OpenAI's JSON function calling format. This is critical for
 * maintaining compatibility with Claude Code's tool orchestration.
 */

// Claude Tool Definition (XML-style converted to JS object)
interface ClaudeToolDefinition {
  name: string;
  description: string;
  input_schema: {
    type: 'object';
    properties: Record<string, ClaudeProperty>;
    required?: string[];
  };
}

interface ClaudeProperty {
  type: string;
  description?: string;
  enum?: string[];
  default?: unknown;
  items?: ClaudeProperty;
  properties?: Record<string, ClaudeProperty>;
}

// OpenAI Tool Definition
interface OpenAIToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      properties: Record<string, OpenAIProperty>;
      required?: string[];
    };
  };
}

interface OpenAIProperty {
  type: string;
  description?: string;
  enum?: string[];
  default?: unknown;
  items?: OpenAIProperty;
  properties?: Record<string, OpenAIProperty>;
}

// Claude Tool Use Block
interface ClaudeToolUse {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
}

// OpenAI Tool Call
interface OpenAIToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

/**
 * Convert Claude tool definition to OpenAI format
 */
export function claudeToOpenAITool(claudeTool: ClaudeToolDefinition): OpenAIToolDefinition {
  return {
    type: 'function',
    function: {
      name: claudeTool.name,
      description: claudeTool.description,
      parameters: {
        type: 'object',
        properties: convertProperties(claudeTool.input_schema.properties),
        required: claudeTool.input_schema.required
      }
    }
  };
}

/**
 * Convert OpenAI tool definition to Claude format
 */
export function openAIToClaudeTool(openaiTool: OpenAIToolDefinition): ClaudeToolDefinition {
  return {
    name: openaiTool.function.name,
    description: openaiTool.function.description,
    input_schema: {
      type: 'object',
      properties: convertPropertiesBack(openaiTool.function.parameters.properties),
      required: openaiTool.function.parameters.required
    }
  };
}

/**
 * Convert Claude tool use to OpenAI tool call
 */
export function claudeToOpenAIToolCall(toolUse: ClaudeToolUse): OpenAIToolCall {
  return {
    id: toolUse.id,
    type: 'function',
    function: {
      name: toolUse.name,
      arguments: JSON.stringify(toolUse.input)
    }
  };
}

/**
 * Convert OpenAI tool call to Claude tool use
 */
export function openAIToClaudeToolUse(toolCall: OpenAIToolCall): ClaudeToolUse {
  return {
    type: 'tool_use',
    id: toolCall.id,
    name: toolCall.function.name,
    input: JSON.parse(toolCall.function.arguments)
  };
}

/**
 * Convert properties recursively
 */
function convertProperties(
  claudeProps: Record<string, ClaudeProperty>
): Record<string, OpenAIProperty> {
  const result: Record<string, OpenAIProperty> = {};

  for (const [key, prop] of Object.entries(claudeProps)) {
    result[key] = convertProperty(prop);
  }

  return result;
}

function convertProperty(prop: ClaudeProperty): OpenAIProperty {
  const result: OpenAIProperty = {
    type: prop.type,
    description: prop.description,
    enum: prop.enum,
    default: prop.default
  };

  if (prop.type === 'array' && prop.items) {
    result.items = convertProperty(prop.items);
  }

  if (prop.type === 'object' && prop.properties) {
    result.properties = convertProperties(prop.properties);
  }

  return result;
}

function convertPropertiesBack(
  openaiProps: Record<string, OpenAIProperty>
): Record<string, ClaudeProperty> {
  const result: Record<string, ClaudeProperty> = {};

  for (const [key, prop] of Object.entries(openaiProps)) {
    result[key] = convertPropertyBack(prop);
  }

  return result;
}

function convertPropertyBack(prop: OpenAIProperty): ClaudeProperty {
  const result: ClaudeProperty = {
    type: prop.type,
    description: prop.description,
    enum: prop.enum,
    default: prop.default
  };

  if (prop.type === 'array' && prop.items) {
    result.items = convertPropertyBack(prop.items);
  }

  if (prop.type === 'object' && prop.properties) {
    result.properties = convertPropertiesBack(prop.properties);
  }

  return result;
}

/**
 * Parse Claude's XML-style tool definitions from system prompt
 */
export function parseClaudeToolDefinitions(systemPrompt: string): ClaudeToolDefinition[] {
  const tools: ClaudeToolDefinition[] = [];
  
  // Match tool definition blocks
  const toolRegex = /<tool_description>\s*<tool_name>([^<]+)<\/tool_name>\s*<description>([^<]*)<\/description>\s*<parameters>([\s\S]*?)<\/parameters>\s*<\/tool_description>/g;
  
  let match;
  while ((match = toolRegex.exec(systemPrompt)) !== null) {
    const name = match[1].trim();
    const description = match[2].trim();
    const parametersXml = match[3];
    
    const properties = parseParametersXml(parametersXml);
    const required = extractRequiredParameters(parametersXml);
    
    tools.push({
      name,
      description,
      input_schema: {
        type: 'object',
        properties,
        required
      }
    });
  }
  
  return tools;
}

/**
 * Parse XML parameter definitions
 */
function parseParametersXml(xml: string): Record<string, ClaudeProperty> {
  const properties: Record<string, ClaudeProperty> = {};
  
  const paramRegex = /<parameter>\s*<name>([^<]+)<\/name>\s*<type>([^<]+)<\/type>\s*(?:<description>([^<]*)<\/description>\s*)?(?:<required>([^<]*)<\/required>\s*)?<\/parameter>/g;
  
  let match;
  while ((match = paramRegex.exec(xml)) !== null) {
    const name = match[1].trim();
    const type = match[2].trim();
    const description = match[3]?.trim() || '';
    
    properties[name] = {
      type: mapClaudeTypeToOpenAI(type),
      description
    };
  }
  
  return properties;
}

function extractRequiredParameters(xml: string): string[] {
  const required: string[] = [];
  const reqRegex = /<parameter>[\s\S]*?<name>([^<]+)<\/name>[\s\S]*?<required>true<\/required>[\s\S]*?<\/parameter>/g;
  
  let match;
  while ((match = reqRegex.exec(xml)) !== null) {
    required.push(match[1].trim());
  }
  
  return required;
}

function mapClaudeTypeToOpenAI(claudeType: string): string {
  const typeMap: Record<string, string> = {
    'string': 'string',
    'integer': 'integer',
    'number': 'number',
    'boolean': 'boolean',
    'array': 'array',
    'object': 'object'
  };
  
  return typeMap[claudeType.toLowerCase()] || 'string';
}

/**
 * Convert tool definitions to OpenAI format for API call
 */
export function convertToolDefinitionsForOpenAI(
  claudeTools: ClaudeToolDefinition[]
): OpenAIToolDefinition[] {
  return claudeTools.map(claudeToOpenAITool);
}

/**
 * Build OpenAI-compatible tool system prompt
 */
export function buildOpenAIToolSystemPrompt(
  tools: OpenAIToolDefinition[]
): string {
  const toolDescriptions = tools.map(tool => {
    const params = Object.entries(tool.function.parameters.properties)
      .map(([name, prop]) => `    - ${name}: ${prop.type}${prop.description ? ` - ${prop.description}` : ''}`)
      .join('\n');
    
    return `### ${tool.function.name}
${tool.function.description}

Parameters:
${params || '  None'}`;
  }).join('\n\n');

  return `You have access to the following tools:

${toolDescriptions}

To use a tool, call the function with the appropriate parameters. The results will be provided in the response.`;
}

// Export types
export { ClaudeToolDefinition, OpenAIToolDefinition, ClaudeToolUse, OpenAIToolCall };
