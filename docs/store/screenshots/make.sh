#!/usr/bin/env bash
# Rebuilds the store screenshots in docs/store/screenshots/.
#
# 1. Build the app for the web against the test backend:
#      flutter build web --release --no-web-resources-cdn \
#        --dart-define=SUPABASE_URL=http://localhost:54329 \
#        --dart-define=SUPABASE_ANON_KEY=test -o build/web
# 2. bash docs/store/screenshots/make.sh      (FWEB=<dir> to use another build)
#
# Needs Node with Playwright (require('playwright')) and Python 3.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
FWEB="${FWEB:-$ROOT/build/web}"
TOOLS="$HERE/tools"
RAW="$(mktemp -d)"

if [[ ! -f "$FWEB/index.html" ]]; then
  echo "No Flutter web build in $FWEB — see step 1 at the top of this script." >&2
  exit 2
fi

pids=()
cleanup() { for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT
if ! curl -s -o /dev/null localhost:54329/; then
  node "$TOOLS/test-backend.mjs" >/dev/null 2>&1 & pids+=($!)
fi
if ! curl -s -o /dev/null 127.0.0.1:8081/; then
  (cd "$FWEB" && python3 -m http.server 8081 --bind 127.0.0.1 >/dev/null 2>&1) & pids+=($!)
fi
sleep 2

# name | role | route | uz headline | uz line | ru headline | ru line
SHOTS=(
  "1-home|job_seeker|/home|Uyingiz yaqinidagi *ishlar*|Har bir vakansiyada uydan masofa va maosh koʻrinadi|Работа *рядом с домом*|В каждой вакансии — расстояние от дома и зарплата"
  "2-search|job_seeker|/explore/search|Maosh *ochiq* yozilgan|Uydan qancha yoʻl ekani ham koʻrinadi|Зарплата указана *открыто*|И видно, сколько ехать от дома"
  "3-job|job_seeker|/jobs/00000000-0000-4000-8000-000000000010|Yoʻlni *bir tugmada* koʻring|Jamoat transportida qanday borish mumkinligi|Маршрут *в одно касание*|Как доехать на общественном транспорте"
  "4-filters|job_seeker|/explore/filter|Faqat *kerakli* filtrlar|Masofa, jadval, tungi smena, rasmiy ish|Только *нужные* фильтры|Расстояние, график, ночные смены, оформление"
  "5-employer|employer|/employer/dashboard|Vakansiya joylash *bepul*|Eʼlon darhol ilovada, saytda va Telegramda chiqadi|Вакансии — *бесплатно*|Объявление сразу в приложении, на сайте и в Telegram"
  "6-applicants|employer|/employer/jobs|Arizalar *bir joyda*|Nomzodlarni bosqichma-bosqich yuriting|Все отклики *в одном месте*|Кандидаты по этапам: от нового до принятого"
)

for loc in uz ru; do
  mkdir -p "$HERE/play/$loc" "$HERE/ios-6.7/$loc"
  for row in "${SHOTS[@]}"; do
    IFS='|' read -r name role route uzh uzs ruh rus <<<"$row"
    if [[ $loc == uz ]]; then head="$uzh"; sub="$uzs"; else head="$ruh"; sub="$rus"; fi
    LOC=$loc ROLE=$role W=390 H=844 DPR=3 node "$TOOLS/capture.cjs" "$route" "$RAW/$loc-$name.png" >/dev/null
    node "$TOOLS/frame.cjs" "$RAW/$loc-$name.png" "$HERE/play/$loc/$name.jpg" 1080 1920 "$head" "$sub"
    node "$TOOLS/frame.cjs" "$RAW/$loc-$name.png" "$HERE/ios-6.7/$loc/$name.jpg" 1290 2796 "$head" "$sub"
    echo "  $loc/$name"
  done
done

node "$TOOLS/frame.cjs" "$RAW/uz-1-home.png" "$HERE/play/feature-graphic.jpg" 1024 500 \
  "Uyingiz yaqinidagi *ishlar*" "Ish topish va xodim topish — bepul"
echo "  play/feature-graphic.jpg"
