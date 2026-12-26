import { defineConfig } from 'astro/config';

// The page reuses the app's fonts, wordmark and text styles, which live outside this directory.
// Hosted under a subfolder, it needs `base` set to that folder.
export default defineConfig({
    vite: { server: { fs: { allow: ['..'] } } },
});
