// 浏览器版路由：复用 server 的纯业务模块
import { Router } from '../../lib/core/http/router.mjs';
import { nowText } from '../../lib/core/db/time.mjs';
import { createPlanModule } from '../../lib/core/modules/plan.mjs';
import { createMemoModule } from '../../lib/core/modules/memo.mjs';
import { createFitnessModule } from '../../lib/core/modules/fitness.mjs';
import { createDietModule } from '../../lib/core/modules/diet.mjs';
import { createPlayModule } from '../../lib/core/modules/play.mjs';
import { createFinanceModule } from '../../lib/core/modules/finance.mjs';
import { createSettingsModule } from '../../lib/core/modules/settings.mjs';
import { createDashboardModule } from '../../lib/core/modules/dashboard.mjs';
import { createUndoModule } from '../../lib/core/modules/undo.mjs';
import { createLocalBackupModule } from './backup-local.mjs';

export function buildLocalRouter(ctx) {
  const router = new Router();
  router.get('/api/health', () => ({ ok: true, at: nowText(), mode: 'local' }));

  createPlanModule(router, ctx);
  createMemoModule(router, ctx);
  createFitnessModule(router, ctx);
  createDietModule(router, ctx);
  createPlayModule(router, ctx);
  createFinanceModule(router, ctx);
  createSettingsModule(router, ctx);
  createDashboardModule(router, ctx);
  createUndoModule(router, ctx);
  createLocalBackupModule(router, ctx);

  return router;
}
