// 手机版底部导航：向下滚动（手指上滑）时收起，向上滚动时回来
export const NAV_HIDE_AFTER = 24;
export const NAV_SHOW_AFTER = 8;
export const NAV_TOP_ZONE = 8;

/**
 * 根据滚动位置决定导航是否收起。
 * @param {{scrollTop:number, lastScrollTop:number, hidden:boolean}} state
 * @returns {boolean} 下一次是否收起
 */
export function nextNavHidden({ scrollTop = 0, lastScrollTop = 0, hidden = false } = {}) {
  if (scrollTop <= NAV_TOP_ZONE) return false;
  const delta = scrollTop - lastScrollTop;
  if (delta > NAV_HIDE_AFTER) return true;
  if (delta < -NAV_SHOW_AFTER) return false;
  return hidden;
}

/**
 * 给滚动容器挂上自动收起逻辑。返回解绑函数。
 * @param {{main: object, sidebar: object, raf?: Function}} options
 */
export function setupNavAutoHide({ main, sidebar, raf } = {}) {
  if (!main || !sidebar || typeof main.addEventListener !== 'function') return () => {};
  const schedule = raf || ((fn) => setTimeout(fn, 16));
  let lastScrollTop = main.scrollTop || 0;
  let hidden = typeof sidebar.classList.contains === 'function' && sidebar.classList.contains('nav-hidden');
  let pending = false;

  const onScroll = () => {
    const scrollTop = main.scrollTop || 0;
    const next = nextNavHidden({ scrollTop, lastScrollTop, hidden });
    lastScrollTop = scrollTop;
    if (next === hidden) return;
    hidden = next;
    if (pending) return;
    pending = true;
    schedule(() => {
      pending = false;
      sidebar.classList.toggle('nav-hidden', hidden);
    });
  };

  main.addEventListener('scroll', onScroll, { passive: true });
  return () => main.removeEventListener('scroll', onScroll);
}
