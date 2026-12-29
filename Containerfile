# Copyright (C) 2024-2026 Swissmakers GmbH
# Author: Michael André Reber
# License: AGPL-3.0-or-later
# https://github.com/getmatinee/matinee
#
# Builds the Matinee web interface as a Next.js standalone server on port 3000

FROM node:24.21.0-alpine AS base

FROM base AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_API_URL=
RUN NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL npm run build && sh scripts/install-standalone.sh /srv/web

FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=builder /srv/web ./

USER node

EXPOSE 3000
ENV PORT=3000
# The runtime sets HOSTNAME to the container id, and server.js would then listen on the network address only, out of reach of the health check
ENV HOSTNAME=0.0.0.0

CMD ["node", "server.js"]
