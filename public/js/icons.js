/* =========================================================================
   CHAIN REACTION — outline icons (24 x 24, stroke = currentColor)
   ========================================================================= */
const wrap = (d, size) => '<svg width="' + (size || 24) + '" height="' + (size || 24) + '" viewBox="0 0 24 24" fill="none" '
  + 'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';

const D = {
  truck:    '<path d="M2.5 6.5h11v9.5h-11z"/><path d="M13.5 10h4l3.5 3.5V16h-7.5z"/><circle cx="6.5" cy="17.5" r="1.9"/><circle cx="17" cy="17.5" r="1.9"/>',
  envelope: '<rect x="3" y="6" width="18" height="12.5" rx="1.6"/><path d="M3.6 7l8.4 6.2L20.4 7"/>',
  slip:     '<path d="M6.5 3h7.5l4 4v14h-11.5z"/><path d="M14 3v4h4"/><path d="M9.5 11.5h5.5M9.5 14.5h5.5M9.5 17.5h3"/>',
  factory:  '<path d="M3 20.5h18"/><path d="M4 20.5V11l5 3.2V11l5 3.2V11l4 2.6"/><path d="M17.5 20.5V4.5h3v16"/>',
  warehouse:'<path d="M3 10l9-6 9 6v10.5H3z"/><path d="M7 20.5v-7h10v7"/><path d="M7 16.5h10"/>',
  hub:      '<rect x="3" y="8" width="18" height="12.5" rx="1.2"/><path d="M8 8V4.5h8V8"/><path d="M3 13h18"/><path d="M10.5 16h3"/>',
  store:    '<path d="M4.2 9h15.6l-1.4-4.5H5.6z"/><path d="M5 9v11.5h14V9"/><path d="M10 20.5v-5h4v5"/>'
          + '<path d="M4.2 9c0 1.5 1.2 2.6 2.6 2.6S9.4 10.5 9.4 9c0 1.5 1.2 2.6 2.6 2.6s2.6-1.1 2.6-2.6c0 1.5 1.2 2.6 2.6 2.6s2.6-1.1 2.6-2.6"/>',
  customers:'<circle cx="9" cy="8" r="3"/><path d="M3.5 19.5c.8-3.3 3-5.2 5.5-5.2s4.7 1.9 5.5 5.2"/><circle cx="17" cy="9" r="2.4"/><path d="M15.6 14.3c2.4.1 4.2 1.9 4.9 5"/>',
  production:'<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  clock:    '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  coin:     '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7"/><path d="M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
  alert:    '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.3" r=".6" fill="currentColor"/>',
  mute:     '<path d="M4.5 9.5h3.5l4.5-4v13l-4.5-4H4.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  tool:     '<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16.5V20"/><path d="M11 7.6l-.8 5.8M14.4 7.6l-.8 5.8M8.8 9.4h6.8M8.4 11.8h6.8"/>',
  goal:     '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.8"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  box:      '<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="1.6"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
  /* products */
  bag:      '<path d="M5 9h14l-1.2 11.5H6.2z"/><path d="M9 9V7.2a3 3 0 0 1 6 0V9"/>',
  champagne:'<path d="M10 2.5h4v3.5l1.5 3.2v11.8a.9.9 0 0 1-.9.9H9.4a.9.9 0 0 1-.9-.9V9.2L10 6z"/><path d="M8.5 13.5h7"/>',
  perfume:  '<rect x="6" y="9" width="12" height="12.5" rx="2.2"/><path d="M10 9V6.2h4V9"/><path d="M9.2 4h5.6"/><path d="M12 4V2.2"/>',
  watches:  '<circle cx="12" cy="12" r="5"/><path d="M12 9.6V12l1.6 1.4"/><path d="M9.2 7.6 9.8 3h4.4l.6 4.6M9.2 16.4l.6 4.6h4.4l.6-4.6"/>',
  jewelry:  '<circle cx="12" cy="15" r="6"/><path d="M9.4 6.4 12 9l2.6-2.6L13.2 3.8h-2.4z"/>',
  classic:  '<path d="M5 8h10v12.2a.9.9 0 0 1-.9.9H5.9a.9.9 0 0 1-.9-.9z"/><path d="M15 11h2.4a1.6 1.6 0 0 1 1.6 1.6v3a1.6 1.6 0 0 1-1.6 1.6H15"/>'
          + '<path d="M5 8c0-1.9 1.4-3 3-3 .5-1.3 1.6-2.1 3-2.1s2.6.8 3 2.1c1.3.2 2 1.2 2 3"/>',
  custom:   '<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>'
};

export const icon = (name, size) => wrap(D[name] || D.box, size);
/* the four links, upstream to downstream, and the customers */
export const LINK_ICONS = ['factory', 'warehouse', 'hub', 'store'];
export const linkIcon = (k, size) => icon(LINK_ICONS[k], size);
export const productIcon = (key, size) => icon(D[key] ? key : 'custom', size);
