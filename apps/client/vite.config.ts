import { defineConfig } from 'vite';
import brand from '../../brand.json';

const name = (process.env.BRAND_NAME ?? brand.name).trim();
if (!name || ![brand.accent, brand.secondaryAccent].every(color => /^#[\da-f]{6}$/i.test(color))) {
  throw new Error('Provide a product name and two six-digit hex colors.');
}
if (!/^\/[\w-][\w./-]*$/.test(brand.icon)) {
  throw new Error('Use a local icon path relative to the public root, e.g. /icon.svg');
}

export default defineConfig(({mode})=>({
  ...(mode==='live' ? {root:'live',publicDir:false} : {}),
  envDir: '../..',
  plugins: [{
    name: 'product-brand',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const title = name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
        return html
          .replaceAll('{{icon}}', mode === 'live' ? `../public${brand.icon}?no-inline` : brand.icon)
          .replaceAll('{{accent}}', brand.accent)
          .replaceAll('{{secondaryAccent}}', brand.secondaryAccent)
          .replaceAll('{{name}}', () => title);
      },
    },
  }],
  build: {
    chunkSizeWarningLimit: 650,
    ...(mode==='live' ? {outDir:'../dist-live',emptyOutDir:true} : {}),
  },
}));
