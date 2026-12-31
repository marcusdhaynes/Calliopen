#!/usr/bin/env bash
set -euo pipefail
# Disposable/public-source fixture only; never write a developer's real .env.
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "${GITHUB_REPOSITORY:-}" = marcusdhaynes/Calliopen
work=$(mktemp -d "$RUNNER_TEMP/calliopen-env-fixture.XXXXXX")
trap 'rm -rf "$work"' EXIT
git archive HEAD | tar -xf - -C "$work"
cd "$work"
test ! -e .env && test ! -e .env.production && test ! -e .env.local && test ! -e .env.production.local
test -z "$(grep -R -n -E 'GEMINI_API_KEY|GoogleGenAI|@google/genai' src server.ts vite.config.ts || true)"
npm ci --ignore-scripts --no-audit --no-fund
mkdir -p "$work/clean-home"
# Credential-scrubbed exact current patched baseline, no ambient env keys.
env -i PATH="$PATH" HOME="$work/clean-home" NODE_ENV=production NPM_CONFIG_USERCONFIG=/dev/null npm run build:web
python3 - <<'PY'
import pathlib,hashlib,json
p=pathlib.Path('dist');assert p.is_dir()
out={str(f.relative_to(p)):hashlib.sha256(f.read_bytes()).hexdigest()for f in p.rglob('*')if f.is_file()}
pathlib.Path('fixture-assets.json').write_text(json.dumps(out,sort_keys=True))
expected={'assets/index-CsmPFn23.css':'d5e15338debdb4b7f3ca9fbe702a57cf11c995516acf9fafd2f1843b80dc92ca','assets/index-OUI_Gz4w.js':'e65a92097ab74167996b5eed0f30953c5f64a65b445c14f85325777e5adc3dff','index.html':'19eb0f10bd3fed1e606c2633b7c099b06739805970a44655a3b5389277f4aa61'}
assert out==expected,'Exact held asset inventory changed; requalify current source before signing'
PY
printf '%s\n' 'GEMINI_API_KEY=FAKE_SUR_DOTENV_CANARY_20261231' 'VITE_GEMINI_API_KEY=FAKE_SUR_DOTENV_VITE_CANARY_20261231' 'VITE_SUPABASE_SERVICE_ROLE_KEY=FAKE_SUR_DOTENV_SERVICE_CANARY_20261231' > .env.production
env -i PATH="$PATH" HOME="$work/clean-home" NODE_ENV=production GEMINI_API_KEY=FAKE_SUR_ENV_CANARY_20261231 VITE_GEMINI_API_KEY=FAKE_SUR_ENV_VITE_CANARY_20261231 VITE_SUPABASE_SERVICE_ROLE_KEY=FAKE_SUR_ENV_SERVICE_CANARY_20261231 NPM_CONFIG_USERCONFIG=/dev/null npm run build:web
python3 - <<'PY'
import pathlib,hashlib,json
p=pathlib.Path('dist');out={}
for f in p.rglob('*'):
 if f.is_file():
  b=f.read_bytes();assert b'FAKE_SUR_' not in b,'Synthetic credential canary leaked'
  out[str(f.relative_to(p))]=hashlib.sha256(b).hexdigest()
assert out==json.loads(pathlib.Path('fixture-assets.json').read_text())
print('PASS exact deterministic public-source asset bytes; synthetic env and dotenv credential sentinels excluded')
PY
