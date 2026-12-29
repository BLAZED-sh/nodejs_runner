FROM node:24-alpine3.22

RUN apk update && apk add --no-cache dumb-init

ARG UNAME=runner
ARG UID=1001
ARG GID=1001
RUN adduser -D $UNAME -g $GID -u $UID

USER $UNAME

WORKDIR /app

# Code exec
EXPOSE 42069
# Debug
EXPOSE 42070

# Only what the runner needs: tenants can read everything in here, and a CI
# checkout's .git/config holds a GitHub token.
COPY package.json pnpm-lock.yaml index.js ./

RUN corepack pnpm install

HEALTHCHECK --interval=1s --timeout=2s --retries=10 \
  CMD wget -qO- http://127.0.0.1:42069/ || exit 1

#ENTRYPOINT ["dumb-init", "node", "--inspect=0.0.0.0:42070", "index.js"]
ENTRYPOINT ["dumb-init", "node", "index.js"]
