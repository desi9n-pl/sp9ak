import { defineConfig } from 'astro/config';

// The page reuses the app's fonts, wordmark and text styles, which live outside this directory.
// Asset paths are relative to the page, so the build works in the root of a domain and in a subfolder.
export default defineConfig({
    build: { assetsPrefix: '.' },
    vite: { server: { fs: { allow: ['..'] } } },
});
