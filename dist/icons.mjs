const paths = {
  store:'<path d="M3 9l2-5h14l2 5v2a2 2 0 0 1-4 0 2 2 0 0 1-5 0 2 2 0 0 1-5 0 2 2 0 0 1-4 0V9Zm2 4v7h14v-7M9 20v-5h5v5"/>',
  truck:'<path d="M2 5h12v11H2zM14 9h4l3 4v3h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  'map-pin':'<path d="M19.5 10c0 5-7.5 11-7.5 11S4.5 15 4.5 10a7.5 7.5 0 1 1 15 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  'chevron-down':'<path d="m6 9 6 6 6-6"/>',
  'arrow-left':'<path d="M20 12H4m7-7-7 7 7 7"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',
  x:'<path d="m6 6 12 12M6 18 18 6"/>',
  bag:'<path d="M4 8h16l-1 13H5L4 8Z"/><path d="M8 9V7a4 4 0 1 1 8 0v2"/>',
  basket:'<path d="m7 9 4-6m6 6-4-6M2 10h20l-3 10H5L2 10Z"/><path d="m8 13 1 4m7-4-1 4M12 13v4"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.2"/>',
  package:'<path d="m3 8 9-5 9 5v9l-9 5-9-5Z"/><path d="m3 8 9 5 9-5M12 13v9M7 5.5l10 5"/>',
  dairy:'<path d="M9 3h6v3l2 3v11H7V9l2-3V3Zm0 3h6M7 10h10"/>',
  coffee:'<path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm12 1h2a3 3 0 0 1 0 6h-2M3 21h16M7 3v2m4-2v2"/>',
  eggs:'<path d="M19 15a7 7 0 0 1-14 0c0-4 4-12 7-12s7 8 7 12Z"/>',
  snacks:'<path d="m4 5 3-1 2 1 3-1 2 1 3-1 3 1-2 4v6l2 4-3 1-2-1-3 1-2-1-3 1-3-1 2-4V9Z"/>',
  pantry:'<path d="M6 8h12v12H6zM5 4h14v4H5zM8 12h8v4H8z"/>',
  drinks:'<path d="M10 3h4v4l3 4v9H7v-9l3-4Zm-3 11h10"/>',
  bakery:'<path d="M6 10a3 3 0 0 1-1-6c1-2 4-2 6-1 3-1 6-1 7 1a3 3 0 0 1 0 6v9H6Z"/>',
  household:'<path d="M9 4h6v4l3 3v9H6v-9l3-3Zm0 0V2h7M8 14h8"/>',
  locate:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  list:'<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  account:'<circle cx="12" cy="8" r="3.5"/><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/>',
  scale:'<path d="M4 5h16M12 3v16m-5 2h10M6 5l-4 8h8L6 5Zm12 0-4 8h8l-4-8Z"/>'
};
export function icon(name) {
  return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+(paths[name]||paths.package)+'</svg>';
}
