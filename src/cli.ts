#!/usr/bin/env node
/**
 * Claude Code OpenAI - CLI Entry Point
 */

import * as readline from 'readline';
import { ClaudeCodeOpenAI, getClient, resetClient, CreateMessageResponse } from './index.js';

// CLI colors
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

// ASCII Banner
const BANNER = `
${colors.cyan}╔════════════════════════════════════════════════════════════════╗
║                                                                ║
║   ${colors.bright}Claude Code OpenAI${colors.reset}${colors.cyan} - Modified CLI with Codex OAuth     ║
║                                                                ║
╚════════════════════════════════════════════════════════════════╝${colors.reset}
`;

// Parse command line arguments
function parseArgs(): { command: string; args: string[]; flags: Record<string, unknown> } {
  const args = process.argv.slice(2);
  const flags: Record<string, unknown> = {};
  const positional: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    
    if (arg.startsWith('--')) {
      const [key, value] = arg.slice(2).split('=');
      if (value !== undefined) {
        flags[key] = value;
      } else if (args[i + 1] && !args[i + 1].startsWith('-')) {
        flags[key] = args[++i];
      } else {
        flags[key] = true;
      }
    } else if (arg.startsWith('-')) {
      flags[arg.slice(1)] = true;
    } else {
      positional.push(arg);
    }
  }

  return {
    command: positional[0] || 'interactive',
    args: positional.slice(1),
    flags
  };
}

// Print help
function printHelp(): void {
  console.log(`
${colors.bright}Claude Code OpenAI${colors.reset} - Modified CLI with OpenAI Codex OAuth

${colors.bright}Usage:${colors.reset}
  claude-openai [options]
  claude-openai <command> [options]

${colors.bright}Commands:${colors.reset}
  interactive    Start interactive chat mode (default)
  auth           Manage authentication
  help           Show this help message

${colors.bright}Authentication Options:${colors.reset}
  --login          Start OAuth login flow
  --logout         Clear stored credentials
  --status         Show authentication status

${colors.bright}Configuration Options:${colors.reset}
  --model <name>   Set default model
  --verbose        Enable verbose logging

${colors.bright}Examples:${colors.reset}
  claude-openai                        Start interactive mode
  claude-openai --login                Login with ChatGPT subscription
  claude-openai "fix the bug in app.js"  Run single prompt

${colors.bright}Environment Variables:${colors.reset}
  OPENAI_CLIENT_ID    Custom OAuth client ID
`);
}

// Interactive chat loop
async function interactiveChat(client: ClaudeCodeOpenAI): Promise<void> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  console.log(`\n${colors.green}✅ Ready!${colors.reset} Type your message and press Enter.`);
  console.log(`${colors.dim}Type /help for commands, /exit to quit.${colors.reset}\n`);

  const conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];

  const prompt = (query: string): Promise<string> => {
    return new Promise(resolve => rl.question(query, resolve));
  };

  while (true) {
    const input = await prompt(`${colors.cyan}➤${colors.reset} `);
    const trimmed = input.trim();
    
    if (!trimmed) continue;

    // Handle commands
    if (trimmed.startsWith('/')) {
      const [cmd, ...cmdArgs] = trimmed.slice(1).split(' ');
      
      switch (cmd.toLowerCase()) {
        case 'exit':
        case 'quit':
          console.log(`\n${colors.dim}Goodbye!${colors.reset}`);
          rl.close();
          return;
        
        case 'help':
          console.log(`
${colors.bright}Commands:${colors.reset}
  /help      Show this help
  /status    Show connection status
  /clear     Clear conversation history
  /model     Change model
  /exit      Exit the program
`);
          break;
        
        case 'status':
          const status = client.getStatus();
          console.log(`
${colors.bright}Status:${colors.reset}
  Authenticated: ${status.authenticated ? `${colors.green}Yes${colors.reset}` : `${colors.red}No${colors.reset}`}
  Provider: ${status.provider}
  Model: ${status.model}
  ${status.expiresAt ? `Token expires: ${status.expiresAt.toLocaleString()}` : ''}
`);
          break;
        
        case 'clear':
          conversationHistory.length = 0;
          console.log(`${colors.dim}Conversation history cleared.${colors.reset}`);
          break;
        
        case 'model':
          if (cmdArgs[0]) {
            client.setConfig({ model: cmdArgs[0] });
            console.log(`${colors.dim}Model changed to: ${cmdArgs[0]}${colors.reset}`);
          } else {
            console.log(`Current model: ${client.getConfig().model}`);
          }
          break;
        
        default:
          console.log(`${colors.red}Unknown command: /${cmd}${colors.reset}`);
      }
      continue;
    }

    // Send message to AI
    conversationHistory.push({ role: 'user', content: trimmed });

    try {
      process.stdout.write(`${colors.yellow}◇${colors.reset} `);
      
      const response = await client.createMessage({
        model: client.getConfig().model,
        max_tokens: 4096,
        messages: conversationHistory.map(m => ({
          role: m.role,
          content: m.content
        }))
      });

      // Extract text content
      let responseText = '';
      if (typeof response.content === 'string') {
        responseText = response.content;
      } else if (Array.isArray(response.content)) {
        responseText = response.content
          .filter(block => block.type === 'text')
          .map(block => block.text || '')
          .join('');
      }

      console.log(responseText);
      console.log();
      
      // Add to history
      conversationHistory.push({ role: 'assistant', content: responseText });

    } catch (error) {
      console.error(`\n${colors.red}Error: ${error instanceof Error ? error.message : String(error)}${colors.reset}\n`);
    }
  }
}

// Run authentication flow
async function handleAuth(flags: Record<string, unknown>): Promise<void> {
  const client = getClient();
  
  if (flags.login) {
    console.log(`${colors.cyan}🔐 Starting OAuth login...${colors.reset}\n`);
    await client.initialize();
    const status = client.getStatus();
    console.log(`\n${colors.green}✅ Authentication successful!${colors.reset}`);
    if (status.expiresAt) {
      console.log(`   Token expires: ${status.expiresAt.toLocaleString()}`);
    }
  } else if (flags.logout) {
    client.logout();
  } else if (flags.status) {
    await client.initialize();
    const status = client.getStatus();
    console.log(`
${colors.bright}Authentication Status:${colors.reset}
  Authenticated: ${status.authenticated ? `${colors.green}Yes${colors.reset}` : `${colors.red}No${colors.reset}`}
  Provider: ${status.provider}
  Model: ${status.model}
  ${status.expiresAt ? `Token expires: ${status.expiresAt.toLocaleString()}` : ''}
`);
  } else {
    console.log(`${colors.yellow}Usage: claude-openai auth --login|--logout|--status${colors.reset}`);
  }
}

// Main entry point
async function main(): Promise<void> {
  const { command, args, flags } = parseArgs();
  
  console.log(BANNER);
  
  // Handle help
  if (flags.help || flags.h || command === 'help') {
    printHelp();
    return;
  }
  
  // Handle auth commands
  if (flags.login || flags.logout || flags.status || command === 'auth') {
    await handleAuth(flags);
    return;
  }
  
  // Initialize client
  const client = getClient({
    model: flags.model as string,
    verbose: flags.verbose as boolean
  });
  
  try {
    await client.initialize();
  } catch (error) {
    console.error(`${colors.red}Error: ${error instanceof Error ? error.message : String(error)}${colors.reset}`);
    process.exit(1);
  }
  
  // Handle single prompt
  if (args.length > 0 || command !== 'interactive') {
    const prompt = args.length > 0 ? args.join(' ') : command;
    
    if (prompt && prompt !== 'interactive') {
      console.log(`${colors.cyan}➤${colors.reset} ${prompt}`);
      process.stdout.write(`${colors.yellow}◇${colors.reset} `);
      
      const response = await client.createMessage({
        model: client.getConfig().model,
        max_tokens: 4096,
        messages: [{ role: 'user', content: prompt }]
      });
      
      if (typeof response.content === 'string') {
        console.log(response.content);
      } else if (Array.isArray(response.content)) {
        console.log(response.content
          .filter(block => block.type === 'text')
          .map(block => block.text || '')
          .join(''));
      }
      console.log();
      return;
    }
  }
  
  // Interactive mode
  await interactiveChat(client);
}

// Run main
main().catch(error => {
  console.error(`${colors.red}Fatal error: ${error.message}${colors.reset}`);
  process.exit(1);
});
