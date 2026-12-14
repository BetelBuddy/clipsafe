import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, buildAllRoutes, renderRouteHtml } from './seo-core.mjs';

export function prerenderAllRoutes(rootDir = REPO_ROOT) {
  const distDir = path.join(rootDir, 'dist');
  const templatePath = path.join(distDir, 'index.html');

  if (!fs.existsSync(templatePath)) {
    throw new Error(`dist/index.html not found at ${templatePath}. Run "vite build" first.`);
  }

  const templateHtml = fs.readFileSync(templatePath, 'utf8');
  const { data, routes } = buildAllRoutes(rootDir);

  let written = 0;
  for (const route of routes) {
    const rendered = renderRouteHtml(templateHtml, data.site, route);
    if (route.path === '/') {
      fs.writeFileSync(templatePath, rendered, 'utf8');
    } else {
      const cleanRoute = route.path.replace(/^\/+|\/+$/g, '');
      const outDir = path.join(distDir, cleanRoute);
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'index.html'), rendered, 'utf8');
    }
    written += 1;
  }

  return { written, totalRoutes: routes.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { written } = prerenderAllRoutes();
  console.log(`[SEO] Pre-rendered ${written} static HTML routes into dist/.`);
}
