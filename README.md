# Claude Code OpenAI

A modified version of the Anthropic Claude Code CLI that supports **OpenAI Codex OAuth authentication**, allowing you to use your ChatGPT Plus/Pro subscription instead of requiring an Anthropic API key.

> ⚠️ **Disclaimer**: This project is for educational and research purposes. Use at your own risk. See [Legal Considerations](#legal-considerations).

## Features

- 🔐 **OpenAI Codex OAuth** - Authenticate with your existing ChatGPT subscription
- 🔄 **Claude Code Compatibility** - Preserves the Claude Code tool ecosystem and UX
- 🤖 **Multi-Model Support** - Use GPT-4 Turbo, GPT-4o, or GPT-3.5 Turbo
- 🛠️ **Tool Orchestration** - Maintains tool calling for bash, files, git, etc.
- 📦 **Drop-in Replacement** - Compatible with Claude Code's interface

## Prerequisites

- Node.js 18+ 
- A ChatGPT Plus or Pro subscription
- Git (for version control features)

## Quick Start

### Installation

```bash
# Clone the repository
git clone https://github.com/korfalor-cloud/claude-code-openai.git
cd claude-code-openai

# Install dependencies
npm install

# Build the project
npm run build
```

### Running the CLI

Choose one of these methods:

```bash
# Method 1: Using npm (recommended)
npm start

# Method 2: Run directly with node
node bin/claude-openai

# Method 3: Make executable (Unix/Mac)
chmod +x bin/claude-openai
./bin/claude-openai

# Method 4: Install globally
npm link
claude-openai
```

### First-Time Setup

```bash
# Start the CLI (will prompt for OAuth login)
npm start

# Or run the auth command
node bin/claude-openai auth --login
```

A browser window will open for ChatGPT authentication. After logging in, your credentials are securely stored locally.

## Usage

### Interactive Mode

```bash
# Start interactive chat
claude-openai

# With a specific model
claude-openai --model gpt-4-turbo
```

### Single Prompt

```bash
# Run a single prompt
claude-openai "analyze the codebase structure"

# Fix a bug
claude-openai "fix the null pointer exception in auth.ts"
```

### Commands

| Command | Description |
|---------|-------------|
| `auth --login` | Start OAuth login flow |
| `auth --logout` | Clear stored credentials |
| `auth --status` | Show authentication status |
| `test` | Run verification tests |
| `config` | Configure settings |

### Interactive Commands

Inside the interactive session:

| Command | Description |
|---------|-------------|
| `/help` | Show available commands |
| `/status` | Show connection status |
| `/clear` | Clear conversation history |
| `/model <name>` | Change model |
| `/exit` | Exit the program |

## Configuration

### Configuration File

Create `~/.claude-code-openai/config.json`:

```json
{
  "provider": "openai_codex",
  "model": "gpt-4-turbo",
  "temperature": 0.7,
  "maxTokens": 4096,
  "tools": {
    "bash": {
      "requireConfirmation": ["rm", "sudo", "chmod"],
      "timeout": 120000
    }
  }
}
```

### Environment Variables

| Variable | Description |
|----------|-------------|
| `OPENAI_CLIENT_ID` | Custom OAuth client ID |
| `USE_OPENAI_CODEX` | Set to 'true' to force OpenAI backend |

### Model Mapping

Claude models are automatically mapped to OpenAI equivalents:

| Claude Model | OpenAI Model |
|--------------|--------------|
| claude-3-7-sonnet | gpt-4-turbo |
| claude-3-5-sonnet | gpt-4-turbo |
| claude-3-5-haiku | gpt-3.5-turbo |
| claude-3-opus | gpt-4o |

## Architecture

```
┌──────────────────────────────────────────────┐
│                 CLI Layer                     │
├──────────────────────────────────────────────┤
│  ┌─────────────┐  ┌───────────────────────┐  │
│  │ Auth Module │  │    Config Manager     │  │
│  │ (OpenAI     │  │                       │  │
│  │  OAuth)     │  │                       │  │
│  └──────┬──────┘  └───────────────────────┘  │
│         │                                     │
│  ┌──────▼──────────────────────────────────┐ │
│  │           API Client Layer               │ │
│  │  - Message format transformation         │ │
│  │  - Tool calling conversion               │ │
│  │  - Streaming response handling           │ │
│  └─────────────────────────────────────────┘ │
│                                              │
│  ┌─────────────────────────────────────────┐ │
│  │            Tool System                   │ │
│  │  Bash │ Files │ Git │ LSP │ Web │ etc   │ │
│  └─────────────────────────────────────────┘ │
└──────────────────────────────────────────────┘
```

## Tool System Compatibility

The tool calling system adapts between Claude's XML-style and OpenAI's JSON format:

### Claude Format (Input)
```xml
<tool_use>
  <name>Bash</name>
  <input>
    <command>git status</command>
  </input>
</tool_use>
```

### OpenAI Format (Translated)
```json
{
  "type": "function",
  "function": {
    "name": "Bash",
    "arguments": "{\"command\": \"git status\"}"
  }
}
```

## Troubleshooting

### Authentication Issues

**Problem**: "Authentication timeout"
```bash
# Ensure port 8765 is available
lsof -i :8765
# Or change the port
export OAUTH_REDIRECT_PORT=9000
```

**Problem**: "Token refresh failed"
```bash
# Re-authenticate
claude-openai auth --logout
claude-openai auth --login
```

### API Issues

**Problem**: "Model not available"
- Verify your ChatGPT subscription includes API access
- Check if your account has GPT-4 access

**Problem**: "Tool call format error"
- Some complex tools may not translate perfectly
- Try rephrasing your request

## Development

### Build from Source

```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Run in development mode
npm run dev
```

### Run Tests

```bash
npm run test
```

### Project Structure

```
claude-code-openai/
├── src/
│   ├── index.ts          # Main exports
│   ├── cli.ts            # CLI entry point
│   ├── auth/
│   │   └── openai-codex-auth.ts
│   ├── api/
│   │   └── openai-client.ts
│   ├── tools/
│   │   └── format-adapter.ts
│   └── ...
├── bin/
│   └── claude-openai
├── package.json
├── tsconfig.json
└── README.md
```

## Legal Considerations

⚠️ **Important Disclaimers**:

1. **Terms of Service**: This project involves reverse-engineering proprietary software, which may violate Anthropic's Terms of Service.

2. **OAuth Client ID**: Using OpenAI's OAuth bridge without authorization may violate OpenAI's terms.

3. **No Warranty**: This software is provided "as is" without warranty of any kind.

4. **Account Risk**: Using this modified CLI may result in account suspension by Anthropic or OpenAI.

5. **Security**: Modified authentication code could pose security risks. Audit before use.

## Alternatives

Consider these officially supported alternatives:

| Project | Description |
|---------|-------------|
| [OpenCode](https://github.com/anomalyco/opencode) | Open-source CLI with native Codex OAuth |
| [Official Codex CLI](https://github.com/openai/codex) | OpenAI's official CLI |
| [Aider](https://github.com/Aider-AI/aider) | Multi-provider AI coding assistant |

## Contributing

This is a research project. Contributions that improve compatibility, documentation, or testing are welcome. Please ensure you have legal rights to contribute any code.

## License

UNLICENSED - For educational and research purposes only.

## Acknowledgments

- [Anthropic](https://www.anthropic.com/) for Claude Code
- [OpenAI](https://openai.com/) for the Codex OAuth bridge
- [Geoffrey Huntley](https://github.com/ghuntley) for deobfuscation research
- [OpenCode](https://github.com/anomalyco/opencode) for OAuth reference implementation
