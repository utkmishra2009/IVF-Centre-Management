// Runs before `npm run build` (also on Zoho Catalyst Slate).
// Fails early with a clear message if the source folder did not reach the build server.
import { existsSync, readdirSync } from 'node:fs';

const required = ['index.html', 'src/main.tsx', 'src/app/App.tsx', 'src/assets/brand/sofscript-logo.png', 'public/favicon.png', 'vite.config.ts'];
const missing = required.filter((f) => !existsSync(f));
if (missing.length) {
  const top = readdirSync('.').join(', ');
  console.error('\n✖ Sofscript IVF: required project files are missing on this build server:');
  for (const f of missing) console.error(`   - ${f}`);
  console.error(`\n  Files found in the build root: ${top}`);
  console.error('  Fix: make sure the whole project — including the "src" and "public" folders — is committed/uploaded,');
  console.error('  and that the Slate app root points at the folder that contains package.json.\n');
  process.exit(1);
}
console.log('✓ Project files present — building.');
