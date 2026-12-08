# Деплой GameShelf на сервер (курсова)

Сервер: Oracle Cloud, Ubuntu 24.04, `ssh -i ~/.ssh/labai-oracle ubuntu@92.5.73.246`.

> **Після лаби 5.** Лаба 5 займає `api.` (Notes API на порту 8080) і сторінку на основному домені.
> Робити кроки 5–6 нижче лише ПІСЛЯ того, як викладач перевірив лабу 5: тоді конфіг Nginx для `api.`
> перемикається з `proxy_pass http://127.0.0.1:8080` на `3000`, а сторінка нотаток замінюється сайтом GameShelf.
> Node.js (крок 1) і розширений сертифікат (крок 4) на той момент уже будуть з лаби 5 — ці кроки пропустити.

- Сайт: `https://danylo-labai.politechlinux.webuniverseua.com` (статичні файли з `web/` у `/var/www/html`)
- API: `https://api.danylo-labai.politechlinux.webuniverseua.com` (Nginx → `127.0.0.1:3000`)

Рядки з `$` — команди. **Набирайте їх вручну** — викладач дивиться `history`.

## 0. Перевірити DNS піддомену

На ноутбуці:

```
$ nslookup api.danylo-labai.politechlinux.webuniverseua.com
```

Має повернути `92.5.73.246`. Якщо `can't find` / `NXDOMAIN` — DNS ще не додали, написати викладачу.
**Без цього далі не йти**: certbot не видасть сертифікат, а невдалі спроби витрачають спільний ліміт Let's Encrypt.

## 1. Архітектура процесора і Node.js 22

```
$ uname -m
```

`x86_64` (E2.1.Micro — AMD). Node.js — інтерпретатор, тож наш код не треба компілювати під процесор;
лише `better-sqlite3` має нативну частину — `npm ci` сам скачає збірку саме під `x86_64`.

```
$ curl -fsSL https://deb.nodesource.com/setup_22.x -o nodesource_setup.sh
$ sudo bash nodesource_setup.sh
$ sudo apt install -y nodejs git build-essential
$ node -v
```

На сервері лише 1 ГБ RAM. Якщо `npm ci` або `npm run build` падає з `Killed` — додайте swap:

```
$ sudo fallocate -l 1G /swapfile
$ sudo chmod 600 /swapfile
$ sudo mkswap /swapfile
$ sudo swapon /swapfile
$ echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 2. Код

```
$ cd ~
$ git clone https://github.com/DanyloLabai/game-shelf-kursova.git gameshelf
$ cd gameshelf
$ npm ci
$ npm run build
$ cp .env.example .env
$ nano .env
$ chmod 600 .env
```

У `.env` вписати `RAWG_API_KEY=...`; `CORS_ORIGINS` уже містить адресу сайту.

Ключ API для себе і для сайту (показується ОДИН раз — збережіть):

```
$ npm run keys -- create "danylo"
$ npm run keys -- list
```

## 3. Запуск через systemd (працює після виходу з SSH і після перезавантаження)

```
$ sudo cp deploy/gameshelf.service /etc/systemd/system/
$ sudo systemctl daemon-reload
$ sudo systemctl enable --now gameshelf
$ systemctl is-active gameshelf
$ curl http://127.0.0.1:3000/version
$ curl http://127.0.0.1:3000/author
```

У `/version` має бути справжній git-хеш, а не `unknown`. Логи: `journalctl -u gameshelf -f`.

## 4. Розширити сертифікат на api.

Як вимагає лаба: той самий сертифікат з **обома** іменами. Certbot спитає, чи розширити
існуючий сертифікат — відповідь **`E`** (Expand). Метод standalone, як у лабі 4,
тому Nginx на час отримання зупиняємо.

```
$ DOMAIN=danylo-labai.politechlinux.webuniverseua.com
$ sudo systemctl stop nginx
$ sudo certbot certonly --standalone -d $DOMAIN -d api.$DOMAIN --agree-tos --register-unsafely-without-email
$ sudo systemctl start nginx
$ sudo certbot certificates
```

У `certbot certificates` має бути `Domains: danylo-labai... api.danylo-labai...`.
Папка сертифіката лишається `/etc/letsencrypt/live/danylo-labai.../` — тому конфіг лаби 4 не змінюється.

Хуки з лаби 4 (`renewal-hooks/pre|post`) працюють і далі:

```
$ sudo certbot renew --dry-run
```

## 5. Nginx для api.

```
$ sudo cp deploy/nginx-api.conf /etc/nginx/sites-available/api.$DOMAIN.conf
$ sudo ln -s /etc/nginx/sites-available/api.$DOMAIN.conf /etc/nginx/sites-enabled/
$ sudo nginx -t
$ sudo systemctl reload nginx
```

Якщо `nginx -t` пише `could not build server_names_hash, you should increase server_names_hash_bucket_size`:

```
$ sudo nano /etc/nginx/nginx.conf
```

замінити `# server_names_hash_bucket_size 64;` на `server_names_hash_bucket_size 128;`, знову `sudo nginx -t`.

## 6. Сайт на основному домені

Конфіг основного домену з лаби 4 вже віддає `/var/www/html` — просто кладемо туди файли сайту.
Сторінку лаби 4 зберігаємо як резервну копію.

```
$ sudo cp /var/www/html/index.html /var/www/html/index-lab4.html
$ sudo cp -r ~/gameshelf/web/. /var/www/html/
$ ls -l /var/www/html
```

Сайт сам визначає, що API на `api.` + свій домен, і звертається туди через CORS.

## 7. Перевірка ззовні (з ноутбука)

```
$ curl -I http://api.danylo-labai.politechlinux.webuniverseua.com/health
$ curl -i https://api.danylo-labai.politechlinux.webuniverseua.com/author
$ curl -i https://api.danylo-labai.politechlinux.webuniverseua.com/games
$ curl -H "X-API-Key: gs_..." https://api.danylo-labai.politechlinux.webuniverseua.com/games
```

Очікувано: 301 → https; 200 з ім'ям і групою; 401 без ключа; 200 зі списком.

У браузері:
- `https://danylo-labai.politechlinux.webuniverseua.com` — сайт; вставити ключ угорі праворуч.
- `https://api.danylo-labai.politechlinux.webuniverseua.com/docs` — Swagger.

## Оновлення після нових комітів

```
$ cd ~/gameshelf
$ bash deploy/update.sh
```
