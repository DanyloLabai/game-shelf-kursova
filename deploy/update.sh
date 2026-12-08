#!/usr/bin/env bash
# Оновлення застосунку на сервері після git push з ноутбука:
#   cd ~/gameshelf && bash deploy/update.sh
set -euo pipefail   # зупинитися на першій же помилці

cd "$(dirname "$0")/.."

git pull --ff-only                 # забрати нові коміти з GitHub
npm ci                             # точно ті версії пакетів, що в package-lock.json
npm run build                      # TypeScript → dist/
sudo systemctl restart gameshelf   # перезапуск служби з новим кодом
sudo cp -r web/. /var/www/html/    # оновити сайт на основному домені

sleep 2
curl -s http://127.0.0.1:3000/version
echo
