// 建表与索引：可重复执行（幂等）
const DDL = `
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plan_items (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_date  TEXT NOT NULL,
  title      TEXT NOT NULL,
  time_text  TEXT,
  important  INTEGER NOT NULL DEFAULT 0,
  category   TEXT NOT NULL DEFAULT '其他',
  done       INTEGER NOT NULL DEFAULT 0,
  done_at    TEXT,
  carry_from TEXT,
  shift_id   TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_plan_date ON plan_items(plan_date, deleted_at);

CREATE TABLE IF NOT EXISTS memos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_memo_created ON memos(deleted_at, created_at DESC);

CREATE TABLE IF NOT EXISTS fitness_week_plan (
  weekday    INTEGER PRIMARY KEY,
  content    TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fitness_checkins (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  checkin_date TEXT NOT NULL UNIQUE,
  content      TEXT NOT NULL,
  is_override  INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  deleted_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_checkin_date ON fitness_checkins(checkin_date);

CREATE TABLE IF NOT EXISTS foods (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  kcal       REAL NOT NULL,
  protein    REAL NOT NULL DEFAULT 0,
  fat        REAL NOT NULL DEFAULT 0,
  carbs      REAL NOT NULL DEFAULT 0,
  unit       TEXT NOT NULL DEFAULT '克',
  builtin    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_food_name ON foods(name, deleted_at);

CREATE TABLE IF NOT EXISTS meal_entries (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_date  TEXT NOT NULL,
  meal        TEXT NOT NULL,
  food_id     INTEGER NOT NULL REFERENCES foods(id),
  food_name   TEXT NOT NULL,
  amount      REAL NOT NULL,
  amount_unit TEXT NOT NULL,
  kcal        REAL NOT NULL,
  protein     REAL NOT NULL DEFAULT 0,
  fat         REAL NOT NULL DEFAULT 0,
  carbs       REAL NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_meal_date ON meal_entries(entry_date, deleted_at);

-- 食物收藏：手动放进「收藏」胶囊的食物（与记录无关，取消即删行）
CREATE TABLE IF NOT EXISTS food_favorites (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  food_id    INTEGER NOT NULL REFERENCES foods(id),
  created_at TEXT NOT NULL,
  UNIQUE(food_id)
);

CREATE TABLE IF NOT EXISTS play_items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT NOT NULL,
  category     TEXT NOT NULL DEFAULT '其他',
  note         TEXT,
  status       TEXT NOT NULL DEFAULT 'todo',
  created_at   TEXT NOT NULL,
  completed_at TEXT,
  updated_at   TEXT NOT NULL,
  deleted_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_play_status ON play_items(status, deleted_at);

CREATE TABLE IF NOT EXISTS categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  builtin    INTEGER NOT NULL DEFAULT 0,
  special    INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  UNIQUE(kind, name)
);

-- 周期项目：如“12月旅行”，一个项目下可有多笔不同分类的支出
CREATE TABLE IF NOT EXISTS projects (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_project_name ON projects(deleted_at, name);

CREATE TABLE IF NOT EXISTS transactions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  kind         TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  category_id  INTEGER NOT NULL REFERENCES categories(id),
  project_id   INTEGER REFERENCES projects(id),
  tx_date      TEXT NOT NULL,
  note         TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  deleted_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(tx_date, kind, deleted_at);
`;

export function createSchema(db) {
  db.exec(DDL);
  migrate(db);
  const version = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
  if (!version) {
    db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?)").run('3');
    db.prepare("INSERT INTO meta (key, value) VALUES ('installed_at', ?)").run(new Date().toISOString());
  }
}

/** 轻量迁移：为旧库补齐新增表/列，并把旧“特殊分类”转成周期项目 */
function migrate(db) {
  const versionRow = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
  const current = versionRow ? Number(versionRow.value) : 0;

  // v2：分类增加 special 列（历史遗留，v3 起改由 projects 表承担）
  const catColumns = db.prepare('PRAGMA table_info(categories)').all().map((c) => c.name);
  if (!catColumns.includes('special')) {
    db.exec('ALTER TABLE categories ADD COLUMN special INTEGER NOT NULL DEFAULT 0');
  }

  // v3：流水增加 project_id，旧“特殊分类”迁移为周期项目
  const txColumns = db.prepare('PRAGMA table_info(transactions)').all().map((c) => c.name);
  if (!txColumns.includes('project_id')) {
    db.exec('ALTER TABLE transactions ADD COLUMN project_id INTEGER REFERENCES projects(id)');
  }
  // 索引放在补列之后创建，兼容旧库
  db.exec('CREATE INDEX IF NOT EXISTS idx_tx_project ON transactions(project_id, deleted_at)');

  if (current < 3) {
    const now = new Date().toISOString();
    const legacy = db
      .prepare("SELECT id, name FROM categories WHERE special = 1 AND deleted_at IS NULL")
      .all();
    db.exec('BEGIN');
    try {
      for (const cat of legacy) {
        const exists = db
          .prepare('SELECT id FROM projects WHERE name = ? AND deleted_at IS NULL')
          .get(cat.name);
        let projectId;
        if (exists) {
          projectId = exists.id;
        } else {
          const info = db
            .prepare('INSERT INTO projects (name, created_at, updated_at) VALUES (?, ?, ?)')
            .run(cat.name, now, now);
          projectId = Number(info.lastInsertRowid);
        }
        db.prepare(
          'UPDATE transactions SET project_id = ? WHERE category_id = ? AND deleted_at IS NULL'
        ).run(projectId, cat.id);
      }
      db.prepare('UPDATE categories SET special = 0 WHERE special = 1').run();
      db.prepare(
        "INSERT INTO meta (key, value) VALUES ('schema_version', '3') ON CONFLICT(key) DO UPDATE SET value = '3'"
      ).run();
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}
