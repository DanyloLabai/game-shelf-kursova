// Сервіс, що тримає одне з'єднання з SQLite на весь застосунок.
// Інші сервіси отримують його через конструктор (dependency injection) і роблять запити.

import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { DB, openDatabase } from './open-db';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly db: DB = openDatabase();

  // Під час зупинки застосунку акуратно закриваємо файл бази
  onModuleDestroy() {
    this.db.close();
  }
}
