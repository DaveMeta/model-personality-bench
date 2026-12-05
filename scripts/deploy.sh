#!/bin/zsh
# Deploy the site Worker (davidbarthwell.com/personality-bench) under the factory deploy guard (re-runs itself under it):
#   cd ~/Developer && factory deploy-guard run model-personality-bench -- zsh <repo>/scripts/deploy.sh
# Keys come from Doppler (model-personality-bench/prd).
set -euo pipefail
[[ -n "${FACTORY_DEPLOY_GUARD_ACTIVE:-}" ]] || exec ~/Developer/factory-live/bin/factory deploy-guard run model-personality-bench -- "$0" "$@"
cd "${0:A:h:h}/site"
npm run build --silent
doppler run --project model-personality-bench --config prd -- npx wrangler deploy --env production
