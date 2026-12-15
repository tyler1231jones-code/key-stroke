#!/bin/sh
# Keystroke Build Standard: secret scan
#
# Usage:
#   sh scripts/secret-scan.sh --staged   Scan files staged for commit (used by the pre-commit hook)
#   sh scripts/secret-scan.sh --all      Scan every tracked file (used by audits and CI)
#
# Exit codes: 0 clean, 1 findings, 2 usage or environment error.
#
# The matched text is never printed. Output is file, line and rule name only.
# False positive? Add the comment  secret-scan:allow  on that line, or add the
# path to .secretscanignore. Both need a principal's approval.
#
# Needs only git and a POSIX shell, so it runs the same on Windows (Git Bash),
# macOS and Linux.
#
# Local change from the Build Standard copy (approved by Tyler, 9 Dec 2026):
# .dev.vars.example, Wrangler's template for .dev.vars, is exempt by name like
# .env.example, so its contents are still scanned.

set -u

MODE="${1:---staged}"
SELF="scripts/secret-scan.sh"
IGNORE_FILE=".secretscanignore"
ALLOW_MARK="secret-scan:allow"

case "$MODE" in
  --staged|--all) ;;
  *) echo "usage: sh scripts/secret-scan.sh --staged | --all" >&2; exit 2 ;;
esac

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || {
  echo "secret-scan: not inside a git repository" >&2
  exit 2
}
cd "$(git rev-parse --show-toplevel)" || exit 2

LIST=$(mktemp) || exit 2
HITS=$(mktemp) || exit 2
trap 'rm -f "$LIST" "$HITS"' EXIT INT TERM

found=0
warned=0

# Each rule: KIND NAME PATTERN
#   S = specific token format, always reported
#   G = generic pattern, case-insensitive, skipped when the line is clearly a placeholder
rules() {
  cat <<'EOF'
S private-key-block -----BEGIN [A-Z ]*PRIVATE KEY-----
S aws-access-key (AKIA|ASIA)[0-9A-Z]{16}
S github-token gh[pousr]_[A-Za-z0-9]{36,}
S github-fine-grained-token github_pat_[A-Za-z0-9_]{22,}
S anthropic-api-key sk-ant-[A-Za-z0-9_-]{20,}
S openai-api-key sk-(proj|svcacct|admin)-[A-Za-z0-9_-]{20,}
S openai-legacy-key (^|[^A-Za-z0-9_-])sk-[A-Za-z0-9]{40,}
S stripe-live-key (^|[^A-Za-z0-9])(sk|rk)_live_[A-Za-z0-9]{16,}
S stripe-webhook-secret whsec_[A-Za-z0-9]{24,}
S slack-token xox[baprs]-[A-Za-z0-9-]{10,}
S slack-webhook hooks\.slack\.com/services/T[A-Za-z0-9_/]{20,}
S google-api-key AIza[0-9A-Za-z_-]{35}
S sendgrid-api-key SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}
S npm-token npm_[A-Za-z0-9]{36}
S supabase-secret-key sb_secret_[A-Za-z0-9_-]{20,}
S supabase-access-token sbp_[a-f0-9]{40}
S json-web-token eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}
G url-with-password [a-z][a-z0-9+.-]*://[^/:@[:space:]]+:[^/@[:space:]]{6,}@
G hardcoded-credential (password|passwd|pwd|secret|api[_-]?key|apikey|auth[_-]?token|access[_-]?token|client[_-]?secret|private[_-]?key)["']?[[:space:]]*[:=][[:space:]]*["'][^"'[:space:]]{12,}["']
EOF
}

PLACEHOLDER='(\$\{|\$[A-Za-z_(]|<[A-Za-z_ -]+>|\{\{|process\.env|import\.meta\.env|os\.environ|getenv|your[_-]|example|changeme|change[_-]me|placeholder|xxxx|\*\*\*\*|redacted|dummy|sample|test[_-]?(key|secret|password|token)|localhost|127\.0\.0\.1)'

is_ignored() {
  [ "$1" = "$SELF" ] && return 0
  [ -f "$IGNORE_FILE" ] || return 1
  while IFS= read -r pat || [ -n "$pat" ]; do
    case "$pat" in ''|'#'*) continue ;; esac
    # shellcheck disable=SC2254
    case "$1" in $pat) return 0 ;; esac
  done < "$IGNORE_FILE"
  return 1
}

report() {
  # $1 file  $2 line  $3 rule
  echo "  BLOCKED  $1:$2  [$3]"
  found=$((found + 1))
}

# ---- 1. Build the file list -------------------------------------------------

if [ "$MODE" = "--staged" ]; then
  git -c core.quotepath=off diff --cached --name-only --diff-filter=ACMR > "$LIST"
else
  git -c core.quotepath=off ls-files > "$LIST"
fi

if [ ! -s "$LIST" ]; then
  [ "$MODE" = "--staged" ] && exit 0
  echo "secret-scan: no tracked files to scan"
  exit 0
fi

# ---- 2. File names that should never be committed ---------------------------

while IFS= read -r f; do
  is_ignored "$f" && continue
  base=${f##*/}
  case "$base" in
    .env.example|.env.sample|.env.template|.dev.vars.example) ;;
    *.pub) ;;
    .env|.env.*|.dev.vars|.dev.vars.*)
      report "$f" "-" "env-file" ;;
    *.pem|*.key|*.pfx|*.p12|*.jks|*.keystore|id_rsa|id_ed25519|id_ecdsa|.htpasswd)
      report "$f" "-" "key-or-credential-file" ;;
    service-account*.json|*.tfstate|*.tfstate.backup)
      report "$f" "-" "credential-bearing-file" ;;
  esac
done < "$LIST"

# Data files are a warning, not a block: check they hold made-up data only.
if [ "$MODE" = "--staged" ]; then
  git -c core.quotepath=off diff --cached --name-only --diff-filter=A | while IFS= read -r f; do
    case "$f" in
      *.csv|*.xlsx|*.xls|*.sqlite|*.sqlite3|*.db|*.bak|*.dump|*.sql.gz)
        echo "  WARNING  $f  [data-file: confirm it contains no real client data]" ;;
    esac
  done
fi

# ---- 3. Content patterns ----------------------------------------------------

scan_rule() {
  # $1 kind  $2 name  $3 pattern
  if [ "$1" = "G" ]; then flags="-nIiE"; else flags="-nIE"; fi
  if [ "$MODE" = "--staged" ]; then
    git -c core.quotepath=off diff --cached --name-only -z --diff-filter=ACMR \
      | xargs -0 git -c core.quotepath=off grep --cached $flags -e "$3" -- > "$HITS" 2>/dev/null
  else
    git -c core.quotepath=off grep $flags -e "$3" > "$HITS" 2>/dev/null
  fi

  while IFS= read -r hit; do
    file=${hit%%:*}
    rest=${hit#*:}
    line=${rest%%:*}
    text=${rest#*:}
    is_ignored "$file" && continue
    case "$text" in *"$ALLOW_MARK"*) continue ;; esac
    if [ "$1" = "G" ]; then
      printf '%s\n' "$text" | grep -qiE "$PLACEHOLDER" && continue
    fi
    report "$file" "$line" "$2"
  done < "$HITS"
}

RULES=$(mktemp) || exit 2
trap 'rm -f "$LIST" "$HITS" "$RULES"' EXIT INT TERM
rules > "$RULES"

while IFS= read -r rule; do
  kind=${rule%% *}
  rest=${rule#* }
  name=${rest%% *}
  pattern=${rest#* }
  scan_rule "$kind" "$name" "$pattern"
done < "$RULES"

# ---- 4. Result --------------------------------------------------------------

if [ "$found" -gt 0 ]; then
  echo ""
  if [ "$MODE" = "--staged" ]; then
    echo "secret-scan: $found problem(s) found. Nothing was committed."
  else
    echo "secret-scan: $found problem(s) found in tracked files."
  fi
  echo ""
  echo "  1. Remove the value and load it from an environment variable instead."
  echo "  2. If it was ever a real secret, rotate it now. Deleting it is not enough."
  echo "  3. A genuine false positive can be marked with the comment  $ALLOW_MARK"
  echo "     or listed in $IGNORE_FILE, with a principal's approval."
  exit 1
fi

[ "$MODE" = "--all" ] && echo "secret-scan: clean ($(wc -l < "$LIST" | tr -d ' ') files checked)"
exit 0
