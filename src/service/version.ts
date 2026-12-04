// Визначає версію застосунку для службового ендпоінта GET /version.
//  - статична версія береться з package.json (поле "version");
//  - git-версія (хеш коміту) визначається АВТОМАТИЧНО під час запуску
//    командою `git rev-parse`, вручну її ніхто не вписує.

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Скомпільований файл лежить у dist/service/version.js,
// тож корінь проєкту (де package.json і .git) — на дві папки вище.
const projectRoot = join(__dirname, '..', '..');

const pkg = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8'));

function git(args: string): string | null {
  try {
    return execSync(`git ${args}`, {
      cwd: projectRoot,
      stdio: ['ignore', 'pipe', 'ignore'], // помилки git не друкуємо в консоль
    })
      .toString()
      .trim();
  } catch {
    // git не встановлено, папка не репозиторій або ще немає жодного коміту
    return null;
  }
}

// Рахуємо один раз при старті: код, що працює, не змінюється, поки сервер не перезапустять
const commit = git('rev-parse HEAD');

export const versionInfo = {
  name: pkg.name as string,
  version: pkg.version as string,
  git: {
    commit: commit ?? 'unknown',
    short: commit ? commit.slice(0, 7) : 'unknown',
    branch: git('rev-parse --abbrev-ref HEAD') ?? 'unknown',
    // true, якщо є незакомічені зміни (тобто код ≠ точно тому коміту)
    dirty: commit ? git('status --porcelain') !== '' : null,
  },
  node: process.version,
  startedAt: new Date().toISOString(),
};
