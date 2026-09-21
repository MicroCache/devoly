FROM node:24-bookworm-slim AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --frozen-lockfile
COPY apps apps
COPY packages packages
RUN pnpm build

FROM node:24-bookworm-slim AS runtime
ARG TARGETARCH
ENV AZURE_EXTENSION_DIR=/opt/az-extensions
RUN apt-get update \
  && apt-get install -y --no-install-recommends git gh openssh-client ca-certificates curl ripgrep gnupg \
  && mkdir -p /etc/apt/keyrings \
  && curl -fsSL https://packages.microsoft.com/keys/microsoft.asc \
    | gpg --dearmor -o /etc/apt/keyrings/microsoft.gpg \
  && printf 'deb [arch=%s signed-by=/etc/apt/keyrings/microsoft.gpg] https://packages.microsoft.com/repos/azure-cli/ bookworm main\n' "$(dpkg --print-architecture)" \
    > /etc/apt/sources.list.d/azure-cli.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends azure-cli \
  && mkdir -p "$AZURE_EXTENSION_DIR" \
  && az extension add --name azure-devops --only-show-errors \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable \
  && npm install --global @openai/codex @anthropic-ai/claude-code \
  && mkdir -p /tmp/glab \
  && curl -fsSL "https://gitlab.com/gitlab-org/cli/-/releases/v1.117.0/downloads/glab_1.117.0_linux_${TARGETARCH}.tar.gz" \
    | tar -xzf - -C /tmp/glab \
  && mv /tmp/glab/bin/glab /usr/local/bin/glab \
  && chmod +x /usr/local/bin/glab \
  && rm -rf /tmp/glab
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4050
ENV DEVOLY_DATA_DIR=/data
# Let HTTPS Git operations use the provider credentials supplied to their CLIs.
ENV GIT_CONFIG_COUNT=4
ENV GIT_CONFIG_KEY_0=credential.https://github.com.helper
ENV GIT_CONFIG_VALUE_0="!gh auth git-credential"
ENV GIT_CONFIG_KEY_1=credential.https://gitlab.com.helper
ENV GIT_CONFIG_VALUE_1="!glab auth git-credential"
ENV GIT_CONFIG_KEY_2=credential.helper
ENV GIT_CONFIG_VALUE_2="!/usr/local/bin/devoly-gitlab-git-credential"
ENV GIT_CONFIG_KEY_3=credential.helper
ENV GIT_CONFIG_VALUE_3="!/usr/local/bin/devoly-azure-git-credential"
COPY scripts/azure-git-credential.sh /usr/local/bin/devoly-azure-git-credential
COPY scripts/gitlab-git-credential.sh /usr/local/bin/devoly-gitlab-git-credential
RUN chmod +x /usr/local/bin/devoly-azure-git-credential /usr/local/bin/devoly-gitlab-git-credential
COPY --from=build /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
EXPOSE 4050
CMD ["node", "apps/api/dist/server.js"]
