// Fails the build if browser bundles contain database/Stripe/Cloudinary secrets or hardcoded Render API origins,
// or if source statically inlines a secret-like NEXT_PUBLIC_* variable (Next.js embeds those in client bundles).
// Secret values are never printed; only the names of the env vars or files that matched are reported.
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const STATIC_DIR = path.join(ROOT, '.next', 'static');
const SOURCE_EXTENSIONS = /\.(js|jsx|ts|tsx|mjs|cjs)$/;
const SKIPPED_DIRS = new Set(['node_modules', '.next', '.git', '_', 'release', 'out', 'coverage']);

const FORBIDDEN_PATTERNS = [
  { name: 'MongoDB connection string', regex: /mongodb(\+srv)?:\/\//i },
  { name: 'Stripe live secret key', regex: /sk_live_[0-9a-zA-Z]{8,}/ },
  { name: 'Stripe test secret key', regex: /sk_test_[0-9a-zA-Z]{8,}/ },
  { name: 'Stripe webhook secret', regex: /whsec_[0-9a-zA-Z]{8,}/ },
  { name: 'Stripe restricted key', regex: /rk_(live|test)_[0-9a-zA-Z]{8,}/ },
  { name: 'Cloudinary URL with credentials', regex: /cloudinary:\/\/[^\s'"]+:[^\s'"]+@/i },
  { name: 'PEM private key', regex: /-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----/ },
  { name: 'Hardcoded Render API origin', regex: /snatchi-web\.onrender\.com/ }
];

// Static references are inlined by Next.js at build time. Dynamic lookups (process.env[name]) are not.
const STATIC_PUBLIC_SECRET_REF = /process\.env\.NEXT_PUBLIC_[A-Z0-9_]*(SECRET|SECRETE|PASSWORD|MONGO|PRIVATE|API_KEY|_TOKEN)[A-Z0-9_]*/;

const SECRET_ENV_NAME = /(MONGODB_URL|SECRET|PASSWORD|PRIVATE|STRIPE_.*KEY|API_KEY|_TOKEN)/i;
// Stripe publishable keys are designed to be inlined into the browser bundle.
const PUBLIC_BY_DESIGN = new Set(['NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY']);

function walk(dir, accept) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return SKIPPED_DIRS.has(entry.name) ? [] : walk(full, accept);
    }
    return accept(entry.name) ? [full] : [];
  });
}

function listBundleFiles(dir) {
  return walk(dir, (name) => /\.(js|css|map|html|json)$/.test(name));
}

function main() {
  if (!fs.existsSync(STATIC_DIR)) {
    console.error(`Client bundle check: ${STATIC_DIR} not found. Run the production build first.`);
    process.exit(1);
  }

  const failures = [];

  const sourceFiles = walk(ROOT, (name) => SOURCE_EXTENSIONS.test(name));
  for (const file of sourceFiles) {
    const rel = path.relative(ROOT, file);
    if (STATIC_PUBLIC_SECRET_REF.test(fs.readFileSync(file, 'utf8'))) {
      failures.push(`${rel}: static reference to a secret-like NEXT_PUBLIC_* variable (inlined into bundles)`);
    }
  }

  const bundleFiles = listBundleFiles(STATIC_DIR);
  const envSecrets = Object.entries(process.env)
    .filter(
      ([name, value]) =>
        SECRET_ENV_NAME.test(name) && !PUBLIC_BY_DESIGN.has(name) && typeof value === 'string' && value.length >= 12
    )
    .map(([name, value]) => ({ name, value }));

  for (const file of bundleFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);

    for (const { name, regex } of FORBIDDEN_PATTERNS) {
      if (regex.test(content)) failures.push(`${rel}: ${name}`);
    }

    for (const { name, value } of envSecrets) {
      if (content.includes(value)) failures.push(`${rel}: value of env var ${name}`);
    }
  }

  if (failures.length > 0) {
    console.error(`Client bundle check FAILED (${failures.length} finding(s)):`);
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }

  console.log(
    `Client bundle check passed: scanned ${sourceFiles.length} source file(s) and ${bundleFiles.length} bundle file(s); ` +
      `checked ${envSecrets.length} secret env value(s) present in this environment.` +
      (envSecrets.length === 0 ? ' Secret value matching was NOT performed (no secret env values available); pattern checks only.' : '')
  );
}

main();
