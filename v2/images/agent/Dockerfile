# Claude Code and nothing secret. It reaches the build box through `render`, and Anthropic through the proxy.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git curl ca-certificates jq python3 ripgrep \
  && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://claude.ai/install.sh | bash && ln -s /root/.local/bin/claude /usr/local/bin/claude
COPY v2/images/agent/render /usr/local/bin/render
RUN chmod 755 /usr/local/bin/render && git config --system --add safe.directory '*'
WORKDIR /work/repo
