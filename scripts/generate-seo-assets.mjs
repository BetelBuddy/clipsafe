import fs from 'node:fs';
import path from 'node:path';
import {
  REPO_ROOT,
  buildAllRoutes,
  generateRobotsTxt,
  generateSitemapXml,
  generateLlmsTxt,
  generateLlmsFullTxt,
  resolveDeterministicLastmod,
} from './seo-core.mjs';

export function generateAllSeoAssets(rootDir = REPO_ROOT) {
  const { data, categories, tools, routes } = buildAllRoutes(rootDir);
  const publicDir = path.join(rootDir, 'public');
  fs.mkdirSync(publicDir, { recursive: true });

  const lastmod = resolveDeterministicLastmod(rootDir);
  const robotsTxt = generateRobotsTxt(data);
  const sitemapXml = generateSitemapXml(data.site.url, routes, lastmod);
  const llmsTxt = generateLlmsTxt(data, categories, tools);
  const llmsFullTxt = generateLlmsFullTxt(data, categories, tools);

  fs.writeFileSync(path.join(publicDir, 'robots.txt'), robotsTxt, 'utf8');
  fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), sitemapXml, 'utf8');
  fs.writeFileSync(path.join(publicDir, 'llms.txt'), llmsTxt, 'utf8');
  fs.writeFileSync(path.join(publicDir, 'llms-full.txt'), llmsFullTxt, 'utf8');

  return {
    routeCount: routes.length,
    toolCount: tools.length,
    categoryCount: categories.length,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = generateAllSeoAssets();
  console.log(
    `[SEO] Generated robots.txt, sitemap.xml (${result.routeCount} URLs), llms.txt, and llms-full.txt (${result.toolCount} tools across ${result.categoryCount} categories).`,
  );
}
