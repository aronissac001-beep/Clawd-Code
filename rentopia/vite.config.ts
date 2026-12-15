import { defineConfig } from 'vitest/config';

// GitHub Pages project site: https://<user>.github.io/<repo-name>/rentopia/
// In CI GITHUB_REPOSITORY is "owner/repo-name"; BASE_PATH overrides it.
const repo = process.env.GITHUB_REPOSITORY?.split('/')[1];
const base = process.env.BASE_PATH ?? (repo ? `/${repo}/rentopia/` : '/');

export default defineConfig({
  base,
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 900,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
