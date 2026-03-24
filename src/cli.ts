#!/usr/bin/env node
/**
 * Claude Code OpenAI - CLI Entry Point
 * 
 * A modified Claude Code CLI that uses OpenAI ChatGPT Codex OAuth
 * for authentication with ChatGPT Plus/Pro subscriptions.
 */

import { OpenAICodexAuth } from './auth/openai-codex-auth.js';
import { OpenAIClient } from './api/openai-client.js';

// Colors for terminal output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

function printUsage(): void {
  console.log(`
${colors.bright}${colors.cyan}Claude Code OpenAI${colors.reset}
A modified Claude Code CLI with OpenAI Codex OAuth support

${colors.bright}USAGE:${colors.reset}
  claude-openai [COMMAND] [OPTIONS]

${colors.bright}COMMANDS:${colors.reset}
  auth --login      Login with OpenAI ChatGPT account
  auth --status     Check authentication status
  auth --logout     Logout and clear stored tokens
  chat              Start interactive chat session
  --help            Show this help message

${colors.bright}EXAMPLES:${colors.reset}
  # Login with ChatGPT account
  claude-openai auth --login

  # Check authentication status
  claude-openai auth --status

  # Start interactive chat
  claude-openai chat

${colors.bright}AUTH FILE:${colors.reset}
  Tokens are stored in: ~/.codex/auth.json
  
${colors.bright}ENVIRONMENT VARIABLES:${colors.reset}
  OPENAI_CLIENT_ID    Override OAuth client ID
  CODEX_HOME          Custom auth file location

${colors.bright}REQUIREMENTS:${colors.reset}
  - Active ChatGPT Plus or Pro subscription
  - OpenAI account in good standing
`);
}

function printError(message: string): void {
  console.error(`\n${colors.red}❌ Error: ${message}${colors.reset}\n`);
}

function printSuccess(message: string): void {
  console.log(`\n${colors.green}${message}${colors.reset}\n`);
}

function printInfo(message: string): void {
  console.log(`${colors.cyan}${message}${colors.reset}`);
}

/**
 * Handle authentication commands
 */
async function handleAuth(args: string[]): Promise<void> {
  const auth = new OpenAICodexAuth();
  
  if (args.includes('--login') || args.includes('-l')) {
    try {
      // Check if already authenticated
      if (auth.isAuthenticated()) {
        printInfo('Already authenticated. Checking token validity...');
      }
      
      await auth.login();
      
      const status = auth.getStatus();
      if (status.accountId) {
        printSuccess(`✅ Successfully authenticated!`);
        console.log(`   Account ID: ${status.accountId}`);
        if (status.expiresAt) {
          console.log(`   Token expires: ${status.expiresAt.toLocaleString()}`);
        }
      }
    } catch (error) {
      printError(error instanceof Error ? error.message : 'Authentication failed');
      process.exit(1);
    }
  } else if (args.includes('--status') || args.includes('-s')) {
    try {
      const status = auth.getStatus();
      
      if (status.authenticated) {
        printSuccess('✅ Authenticated');
        if (status.accountId) {
          console.log(`   Account ID: ${status.accountId}`);
        }
        if (status.expiresAt) {
          const isExpired = status.expiresAt < new Date();
          const timeLeft = status.expiresAt.getTime() - Date.now();
          const hoursLeft = Math.floor(timeLeft / (1000 * 60 * 60));
          const minsLeft = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
          
          if (isExpired) {
            console.log(`   ${colors.red}Token expired: ${status.expiresAt.toLocaleString()}${colors.reset}`);
          } else {
            console.log(`   Token expires: ${status.expiresAt.toLocaleString()}`);
            console.log(`   Time remaining: ${hoursLeft}h ${minsLeft}m`);
          }
        }
      } else {
        printInfo('❌ Not authenticated');
        console.log('\n   Run `claude-openai auth --login` to authenticate.\n');
      }
    } catch (error) {
      printError(error instanceof Error ? error.message : 'Failed to check status');
    }
  } else if (args.includes('--logout')) {
    try {
      auth.logout();
      printSuccess('✅ Logged out successfully');
    } catch (error) {
      printError(error instanceof Error ? error.message : 'Logout failed');
    }
  } else {
    console.log(`
${colors.bright}Authentication Commands:${colors.reset}

  --login, -l     Login with OpenAI ChatGPT account
  --status, -s    Check authentication status
  --logout        Logout and clear stored tokens
`);
  }
}

/**
 * Start interactive chat
 */
async function startChat(): Promise<void> {
  const auth = new OpenAICodexAuth();
  
  // Check authentication
  if (!auth.isAuthenticated()) {
    printError('Not authenticated. Run `claude-openai auth --login` first.');
    process.exit(1);
  }
  
  const client = new OpenAIClient(auth);
  const status = auth.getStatus();
  
  console.log(`\n${colors.bright}${colors.cyan}═══════════════════════════════════════${colors.reset}`);
  console.log(`${colors.bright}  Claude Code OpenAI - Interactive Chat${colors.reset}`);
  console.log(`${colors.bright}${colors.cyan}═══════════════════════════════════════${colors.reset}`);
  console.log(`\n  Account: ${status.accountId || 'Unknown'}`);
  console.log(`  Model: gpt-4o (via ChatGPT subscription)`);
  console.log(`\n  Type your message and press Enter to send.`);
  console.log(`  Type 'exit', 'quit', or press Ctrl+C to exit.\n`);
  
  // Simple REPL
  const readline = await import('readline');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  
  const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  
  const prompt = () => {
    rl.question(`${colors.green}You: ${colors.reset}`, async (input) => {
      const trimmed = input.trim();
      
      if (['exit', 'quit', 'q'].includes(trimmed.toLowerCase())) {
        console.log(`\n${colors.cyan}Goodbye!${colors.reset}\n`);
        rl.close();
        return;
      }
      
      if (!trimmed) {
        prompt();
        return;
      }
      
      try {
        messages.push({ role: 'user', content: trimmed });
        
        process.stdout.write(`${colors.yellow}Assistant: ${colors.reset}`);
        
        const response = await client.createMessage({
          model: 'claude-3-5-sonnet-20241022',
          max_tokens: 4096,
          messages: messages.map(m => ({ ...m, content: m.content as string | never[] }))
        });
        
        const text = response.content
          .filter(b => b.type === 'text')
          .map(b => b.text)
          .join('\n');
        
        console.log(text);
        
        messages.push({ role: 'assistant', content: text });
      } catch (error) {
        printError(error instanceof Error ? error.message : 'Request failed');
      }
      
      prompt();
    });
  };
  
  prompt();
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage();
    return;
  }
  
  const command = args[0];
  
  switch (command) {
    case 'auth':
      await handleAuth(args.slice(1));
      break;
    case 'chat':
      await startChat();
      break;
    default:
      printError(`Unknown command: ${command}`);
      printUsage();
      process.exit(1);
  }
}

// Run main
main().catch((error) => {
  printError(error instanceof Error ? error.message : 'Unexpected error');
  process.exit(1);
});
