// Fails the build if browser bundles contain database/Stripe secrets or hardcoded Render API origins.
// Secret values are never printed; only the names of the env vars that matched are reported.
const fs = require('fs');
const path = require('path');

const STATIC_DIR = path.join(process.cwd(), '.next', 'static');

const FORBIDDEN_PATTERNS = [
  { name: 'MongoDB connection string', regex: /mongodb(\+srv)?:\/\//i },
  { name: 'Stripe live secret key', regex: /sk_live_[0-9a-zA-Z]{8,}/ },
  { name: 'Stripe test secret key', regex: /sk_test_[0-9a-zA-Z]{8,}/ },
  { name: 'Stripe webhook secret', regex: /whsec_[0-9a-zA-Z]{8,}/ },
  { name: 'Stripe restricted key', regex: /rk_(live|test)_[0-9a-zA-Z]{8,}/ },
  { name: 'Hardcoded Render API origin', regex: /snatchi-web\.onrender\.com/ }
];

const SECRET_ENV_NAME = /(MONGODB_URL|SECRET|PASSWORD|PRIVATE|STRIPE_.*KEY|API_KEY|_TOKEN)/i;

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(full);
    return /\.(js|css|map|html|json)$/.test(entry.name) ? [full] : [];
  });
}

function main() {
  if (!fs.existsSync(STATIC_DIR)) {
    console.error(`Client bundle check: ${STATIC_DIR} not found. Run the production build first.`);
    process.exit(1);
  }

  const files = listFiles(STATIC_DIR);
  const failures = [];

  const envSecrets = Object.entries(process.env)
    .filter(([name, value]) => SECRET_ENV_NAME.test(name) && typeof value === 'string' && value.length >= 12)
    .map(([name, value]) => ({ name, value }));

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(process.cwd(), file);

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
    `Client bundle check passed: scanned ${files.length} file(s); checked ${envSecrets.length} secret env value(s).`
  );
}

main();
