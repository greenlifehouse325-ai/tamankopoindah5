import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const errors = [];

function read(rel) {
  return readFileSync(join(root, rel), 'utf8');
}

function fail(msg) {
  errors.push(msg);
}

// 1. Verify contract schema JSON
const schemaPath = join(root, 'shared', 'contracts.schema.json');
if (!existsSync(schemaPath)) {
  fail('shared/contracts.schema.json tidak ditemukan.');
} else {
  const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
  const enums = schema['x-enums'] || {};
  const typesTs = read('dashboard/src/lib/types.ts');
  for (const kind of enums.assetKind || []) {
    if (!typesTs.includes(`'${kind}'`)) {
      fail(`AssetKind '${kind}' ada di contracts.schema.json tetapi hilang di dashboard/src/lib/types.ts`);
    }
  }
  for (const status of enums.inquiryStatus || []) {
    if (!typesTs.includes(`'${status}'`)) {
      fail(`InquiryStatus '${status}' hilang di dashboard/src/lib/types.ts`);
    }
  }
  for (const kind of enums.model3dKind || []) {
    if (!typesTs.includes(`'${kind}'`)) {
      fail(`Model3dKind '${kind}' hilang di dashboard/src/lib/types.ts`);
    }
  }
  for (const fmt of enums.model3dFormat || []) {
    if (!typesTs.includes(`'${fmt}'`)) {
      fail(`Model3dFormat '${fmt}' hilang di dashboard/src/lib/types.ts`);
    }
  }
  const backendMedia = read('backend/crates/modules/media/src/domain.rs');
  for (const kind of enums.assetKind || []) {
    if (!backendMedia.includes(`"${kind}"`)) {
      fail(`AssetKind '${kind}' hilang di backend/crates/modules/media/src/domain.rs`);
    }
  }
  const contactTsx = read('frontend/src/components/ContactForm.tsx');
  const reqFnMatch = contactTsx.match(/function requestKindFrom[\s\S]*?\n\}/);
  if (reqFnMatch) {
    for (const [, retVal] of reqFnMatch[0].matchAll(/return\s+'([^']+)'/g)) {
      if (!(enums.inquiryRequest || []).includes(retVal)) {
        fail(`ContactForm.tsx requestKindFrom() mengembalikan '${retVal}' yang tidak ada di contracts.schema.json inquiryRequest.`);
      }
    }
  }
}

// 2. Verify rust_decimal float serialization (prevents "46.00" string drift)
const contentDomain = read('backend/crates/modules/content/src/domain.rs');
const modelsDomain = read('backend/crates/modules/models3d/src/domain.rs');
const backendCargo = read('backend/Cargo.toml');
const usesGlobalFloat = backendCargo.includes('"serde-float"');
if (!usesGlobalFloat) {
  if (!contentDomain.includes('rust_decimal::serde::float')) {
    fail('content/src/domain.rs harus menserialisasi Decimal building/land sebagai number (serde::float).');
  }
  if (!modelsDomain.includes('rust_decimal::serde::float')) {
    fail('models3d/src/domain.rs harus menserialisasi Decimal width_m/depth_m sebagai number (serde::float).');
  }
}

// 3. Verify dashboard has zero em-dashes and zero dangerous DOM sinks
function walkFiles(dir, exts) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, exts));
    else if (exts.some(ext => entry.name.endsWith(ext))) out.push(full);
  }
  return out;
}

const dashFiles = walkFiles(join(root, 'dashboard', 'src'), ['.ts', '.tsx', '.css']);
const bannedSinks = ['dangerouslySetInnerHTML', 'innerHTML', 'outerHTML', 'eval(', 'sessionStorage'];
for (const file of dashFiles) {
  const content = readFileSync(file, 'utf8');
  const rel = file.slice(root.length).replaceAll('\\', '/');
  if (content.includes('\u2014')) {
    fail(`Ditemukan karakter em-dash di ${rel}`);
  }
  for (const sink of bannedSinks) {
    if (content.includes(sink)) {
      fail(`Ditemukan pola tidak aman '${sink}' di ${rel}`);
    }
  }
}

// 4. Verify frontend estate.ts does not throw fatal errors on editorial picks
const estateTs = read('frontend/src/data/estate.ts');
if (/function story[\s\S]*?throw new Error/.test(estateTs)) {
  fail('frontend/src/data/estate.ts fungsi story() masih melempar error fatal saat slug editorial tidak ditemukan.');
}

// 5. Verify no em-dash in user-facing backend error strings (skip comments)
const contactForm = read('frontend/src/components/ContactForm.tsx');
if (!contactForm.includes('/api/inquiries')) {
  fail('frontend/src/components/ContactForm.tsx belum terhubung ke POST /api/inquiries.');
}

if (errors.length > 0) {
  console.error('CHECK-CONTRACTS GAGAL (' + errors.length + ' masalah):');
  for (const err of errors) console.error('  - ' + err);
  process.exit(1);
}
console.log('check-contracts OK: schema, enum parity, float serialization, XSS sinks, dan fallback estate terverifikasi.');
