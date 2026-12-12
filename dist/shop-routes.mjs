const pageByPath = new Map([
  ['', 'catalog'],
  ['basket', 'basket'],
  ['comparison', 'comparison'],
  ['saved-baskets', 'saved-baskets'],
  ['nearby', 'nearby'],
  ['account', 'account']
]);

export function shopPage(pathname) {
  const match = /^\/(en(?:\/|$))?([^/]*)(?:\/)?$/.exec(pathname);
  return match ? pageByPath.get(match[2]) : undefined;
}

export function shopPath(view, english) {
  return (english ? '/en/' : '/') + (view === 'catalog' ? '' : view + '/');
}

export function shopShell(pathname) {
  if (!shopPage(pathname)) return pathname;
  return pathname === '/en' || pathname.startsWith('/en/') ? '/en/index.html' : '/index.html';
}
