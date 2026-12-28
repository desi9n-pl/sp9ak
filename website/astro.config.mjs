import { defineConfig } from 'astro/config';

// The page reuses the app's fonts, wordmark and text styles, which live outside this directory.
// Asset paths are relative to the page, so the build works in the root of a domain and in a subfolder.
export default defineConfig({
    // the public address: previews in social media and search engines need absolute links
    site: 'https://sp9ak.desi9n.pl/',
    // the styles sit inside the page: from a separate file the same relative prefix would break the fonts
    // pages are files (en.html), so the same relative paths serve both languages
    build: { format: 'file', assetsPrefix: '.', inlineStylesheets: 'always' },
    vite: { server: { fs: { allow: ['..'] } } },
});
