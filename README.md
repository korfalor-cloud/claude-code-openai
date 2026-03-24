# Claude Code OpenAI

A modified Claude Code CLI that uses **OpenAI ChatGPT Codex OAuth** authentication, allowing you to use your ChatGPT Plus/Pro subscription.

## Features

- 🔐 **OAuth 2.0 with PKCE** - Secure authentication with your ChatGPT account
- 💬 **Interactive Chat** - REPL interface for conversations
- 🔄 **Token Refresh** - Automatic token refresh before expiration
- 📁 **Compatible Auth Storage** - Uses same `~/.codex/auth.json` format as official CLI

## Requirements

- Active **ChatGPT Plus** or **ChatGPT Pro** subscription
- Node.js 18+ 
- OpenAI account in good standing

## Installation

```bash
# Clone the repository
git clone https://github.com/korfalor-cloud/claude-code-openai.git
cd claude-code-openai

# Install dependencies
npm install

# Build
npm run build

# Make executable
chmod +x bin/claude-openai

# Install globally (optional)
npm link
```

## Usage

### Authentication

Login with your ChatGPT account:

```bash
# Using the CLI
./bin/claude-openai auth --login

# Or if installed globally
claude-openai auth --login
```

This will:
1. Open your browser to OpenAI's OAuth page
2. Ask you to sign in with your ChatGPT account
3. Redirect back to complete authentication
4. Save tokens to `~/.codex/auth.json`

### Check Authentication Status

```bash
./bin/claude-openai auth --status
```

### Interactive Chat

```bash
./bin/claude-openai chat
```

### Logout

```bash
./bin/claude-openai auth --logout
```

## API Usage

```typescript
import { ClaudeCodeOpenAI } from '@modified/claude-code-openai';

// Create client
const client = new ClaudeCodeOpenAI({
  model: 'claude-3-5-sonnet-20241022',
  verbose: true
});

// Initialize (triggers login if needed)
await client.initialize();

// Create a message
const response = await client.createMessage({
  model: 'claude-3-5-sonnet-20241022',
  max_tokens: 4096,
  messages: [
    { role: 'user', content: 'Hello, how are you?' }
  ]
});

console.log(response.content);
```

## Model Mapping

Claude models are automatically mapped to GPT equivalents:

| Claude Model | GPT Model |
|--------------|-----------|
| claude-3-opus | o1 |
| claude-3.7-sonnet | gpt-4o |
| claude-3.5-sonnet | gpt-4o |
| claude-3.5-haiku | gpt-4o-mini |
| claude-3-haiku | gpt-4o-mini |

## Configuration

### Environment Variables

| Variable | Description |
|----------|-------------|
| `OPENAI_CLIENT_ID` | Override OAuth client ID |
| `CODEX_HOME` | Custom auth file location |
| `CHATGPT_LOCAL_HOME` | Alternative auth file location |

### Auth File

Tokens are stored in `~/.codex/auth.json` (same location as official Codex CLI):

```json
{
  "tokens": {
    "access_token": "...",
    "refresh_token": "...",
    "id_token": "...",
    "account_id": "..."
  },
  "last_refresh": "2024-01-15T10:30:00.000Z"
}
```

## Troubleshooting

### "Not authenticated" error

Run the login command:
```bash
./bin/claude-openai auth --login
```

### "Token exchange failed" error

This usually means:
1. Your subscription may have expired
2. There's a network connectivity issue
3. OpenAI's OAuth service is experiencing issues

Try logging out and back in:
```bash
./bin/claude-openai auth --logout
./bin/claude-openai auth --login
```

### Browser doesn't open

The CLI prints the OAuth URL. Copy and paste it into your browser manually.

### "Port in use" error

The CLI tries ports 1455-1499. If all are in use, close other applications or wait a moment.

## Technical Details

### OAuth Flow

1. **PKCE Challenge Generation**: Creates a secure code verifier and challenge
2. **Authorization Request**: Opens browser with OAuth parameters
3. **Callback Server**: Starts local HTTP server on port 1455-1499
4. **Code Exchange**: Exchanges authorization code for tokens
5. **Account ID Extraction**: Extracts ChatGPT account ID from ID token

### API Endpoints

| Purpose | Endpoint |
|---------|----------|
| Authorization | `https://auth.openai.com/authorize` |
| Token Exchange | `https://auth.openai.com/oauth/token` |
| Codex API | `https://chatgpt.com/backend-api/codex/responses` |

## Related Projects

- [OpenAI Codex CLI](https://github.com/openai/codex) - Official CLI
- [openai-oauth](https://github.com/EvanZhouDev/openai-oauth) - OAuth implementation reference

## License

MIT

## Disclaimer

This project is not affiliated with or endorsed by OpenAI or Anthropic. Use at your own discretion and in compliance with OpenAI's Terms of Service.
