// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Next.js build configuration for the web app and the mobile static export

// BUILD_TARGET=mobile makes the static export in out-build that the phone app bundles, otherwise the build is a standalone server
const isMobile = process.env.BUILD_TARGET === 'mobile'

// Hosts the image optimizer may fetch artwork from, always localhost:8080 plus the NEXT_PUBLIC_API_URL host when a build bakes it in
function assetRemotePatterns() {
  const patterns = [{ protocol: 'http', hostname: 'localhost', port: '8080', pathname: '/api/assets/**' }]
  const fromEnv = (process.env.NEXT_PUBLIC_API_URL || '').trim()
  if (!fromEnv) return patterns
  const url = new URL(fromEnv)
  const base = url.pathname.replace(/\/$/, '')
  const apiPath = base.endsWith('/api') ? base : `${base}/api`
  patterns.push({
    protocol: url.protocol.replace(/:$/, ''),
    hostname: url.hostname,
    port: url.port,
    pathname: `${apiPath}/assets/**`,
  })
  return patterns
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // next dev would otherwise write its own instruction files into the repository on start
  agentRules: false,
  output: isMobile ? 'export' : 'standalone',
  ...(isMobile
    ? {
        distDir: 'out-build',
        images: { unoptimized: true },
      }
    : {
        outputFileTracingIncludes: {
          '/**': ['./node_modules/@img/**'],
        },
        images: {
          remotePatterns: assetRemotePatterns(),
        },
        async headers() {
          return [
            {
              source: '/assets/img/:path*',
              headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
            },
          ]
        },
      }),
}

module.exports = nextConfig
