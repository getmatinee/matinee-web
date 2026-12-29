// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// PostCSS pipeline with Tailwind, which runs its own Lightning CSS pass and prefixes, so no autoprefixer step takes part

module.exports = {
  plugins: {
    '@tailwindcss/postcss': {},
  },
}
