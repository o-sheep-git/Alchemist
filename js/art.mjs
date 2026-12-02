import { items } from './data.mjs';

const shapes = {
  gather: '<path d="M5 5h14l-2 14H7L5 5ZM3 9h18M9 12l1 4m5-4-1 4M8 5l3-3m5 3-3-3"/>',
  craft: '<path d="M9 3h6m-5 0v6L4 18a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-9V3M7 15c4 3 6-3 10 0m1-10V1m-2 2h4"/>',
  orders: '<path d="M6 3h10a2 2 0 0 1 2 2v15l-3-2-3 2-3-2-3 2V3Zm3 4h6m-6 4h6m-6 4h3"/>',
  medal: '<circle cx="12" cy="9" r="6"/><path d="m7 13-2 9 5-3 2 2 2-2 5 3-2-9M12 6v6m-3-3h6"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
  lock: '<rect x="6" y="10" width="12" height="10" rx="2"/><path d="M9 10V7a3 3 0 1 1 6 0v3m-3 4v2"/>',
  meadow: '<path d="M2 20h20M4 20c0-6 2-9 5-11 0 5-1 9-5 11Zm8 0c1-8 3-13 7-16 1 7-2 12-7 16Z"/>',
  forest: '<path d="m9 2 6 9h-3l4 6H2l4-6H3l6-9Zm0 15v5m8-17 5 8h-3l3 5h-5"/>',
  mine: '<path d="M2 20 6 8l5 1 4-6 7 17H2Zm7 0 2-6 5-1 2 7m-7-11 2 4"/>',
  hill: '<path d="M2 20c4-1 7-7 11-7 3 0 5 4 9 4v3H2ZM8 2v7M4.5 5.5h7m6-1v5m-2.5-2.5h5"/>',
  herb: '<path d="M5 21 18 5M8 17C3 16 3 12 3 10c5 0 7 3 7 5M12 12c-4-3-3-7-2-9 4 2 5 5 4 7M13 12c2-4 6-4 9-3-2 4-6 5-9 3m-4 5c4-3 7-2 9 0-4 3-7 3-9 0Z"/>',
  spring_water: '<path d="M12 2C9 7 5 11 5 15a7 7 0 1 0 14 0c0-4-4-8-7-13ZM8 15c0 2 1 3 3 4"/>',
  small_feather: '<path d="M3 22 16 8M6 18C3 9 11 3 21 2c0 5-2 8-4 10l-4 1 2 1c-2 3-6 5-9 4Z"/>',
  oak_leaf: '<path d="M6 21 16 8M9 18C2 19 1 13 6 12c-2-3 0-6 4-5-1-3 2-6 5-4 4-3 7 1 5 4 2 3 0 6-3 6 0 4-4 6-8 5Z"/>',
  glowcap: '<path d="M3 13C3 7 7 4 12 4s9 3 9 9H3Zm7 0-1 6c0 2 6 2 6 0l-1-6M7 10h1m3-3h1m4 3h1"/>',
  sweet_sap: '<path d="M9 3h6v4l4 3v9l-2 2H7l-2-2v-9l4-3V3ZM8 3h8M5 11c4 2 10 2 14 0m-7 3-2 3h4l-2-3Z"/>',
  hard_stone: '<path d="m3 16 4-9 9-2 5 8-3 6H6l-3-3Zm4-9 5 7 9-1m-9 1-6 5m6-5 4-9"/>',
  blue_crystal: '<path d="m12 2 6 6-2 12-4 2-4-2L6 8l6-6Zm0 0v20M6 8l6 4 6-4"/>',
  cinnabar: '<path d="m2 17 6-9 5 5 4-8 5 12-5 4H7l-5-4Zm6-9 1 13m8-16 1 15"/>',
  moon_drop: '<path d="M14 3c-4 2-4 8 0 11 2 1 4 1 6 0-1 5-6 8-11 6-5-2-7-7-5-11 2-4 6-6 10-6Zm3 4h5m-2.5-2.5v5"/>',
  star_sand: '<path d="m12 2 2.4 6.9 7.6.3-6 4.8 1.9 7.2-5.9-4.2-5.9 4.2L8 14l-6-4.8 7.6-.3L12 2Z"/>',
  healing_potion: '<path d="M9 3h6v4a7 7 0 1 1-6 0V3ZM8 3h8m-4 9v6m-3-3h6"/>',
  purified_water: '<path d="M9 3h6m-5 0v5l-4 5v5l3 3h6l3-3v-5l-4-5V3M7 15c3-2 7 2 10 0"/>',
  wind_charm: '<path d="m12 2 7 7-7 7-7-7 7-7Zm0 14v6m-3-3v2m6-2v2M9 9c2-3 4-3 6 0"/>',
  glow_lantern: '<path d="M9 5a3 3 0 0 1 6 0m-6 0h6l4 4-2 10H7L5 9l4-4ZM5 9h14M7 19h10m-5-8c-1 2-3 3-2 5 1 1 3 1 4 0 1-2-1-3-2-5Z"/>',
  magic_extract: '<path d="M9 3h6v6l4 4v5l-2 3H7l-2-3v-5l4-4V3ZM8 3h8m-9 12c4-3 6 3 10 0m-5-3h.1"/>',
  ward_talisman: '<path d="M12 3c2 2 4 2 7 3v6c0 3-2 6-7 9-5-3-7-6-7-9V6c3-1 5-1 7-3Zm-3 9 2 2 4-4"/>',
  mana_crystal: '<path d="m12 2 7 6-2 9-5 5-5-5-2-9 7-6Zm0 0 3 9-3 11-3-11 3-9ZM5 8l4 3h6l4-3"/>',
  forged_ingot: '<path d="m4 9 13-4 4 6-4 6-13 3-2-6 2-5Zm0 0 3 6 14-4M7 15l-3 5"/>',
  magic_ring: '<path d="M8 9a7 7 0 1 0 8 0M8 4h8l2 3-6 5-6-5 2-3Zm1 3h6"/><circle cx="12" cy="15" r="3"/>',
  moon_staff: '<path d="M7 22 15 9m0-7c-3 1-4 4-2 7 2 2 6 1 7-2-3 1-6-2-5-5ZM5 16l4 3"/>',
  star_necklace: '<path d="M3 3c0 5 3 8 7 9m11-9c0 5-3 8-7 9m-2-3 1.8 4.6 4.7.4-3.6 3 .9 4.7-3.8-2.7-3.8 2.7.9-4.7-3.6-3 4.7-.4L12 9Z"/>',
  golden_elixir: '<path d="M9 3h6m-5 0v5l-5 5v4l4 4h6l4-4v-4l-5-5V3m-2 9 1 2.3 2.5.7-2.5.7-1 2.3-1-2.3-2.5-.7 2.5-.7 1-2.3Z"/>',
};

export function icon(id) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${shapes[id]}</svg>`;
}

export function itemIcon(id) {
  return `<span class="item-icon" style="--ink:${items[id].color}">${icon(id)}</span>`;
}

const landscapes = {
  meadow: '<circle cx="251" cy="47" r="30" fill="#edd9a9"/><path fill="#97a489" d="m0 130 63-35 39 14 38-26 49 39 41-43 105 55 85-35v81H0Z"/><path fill="#6c886a" d="M0 150q76-34 142-10t126-19 152 7v55H0Z"/><path fill="#456b54" d="M0 173q83-52 151-27 80 34 155-4 51-20 114 2v42H0Z"/><path fill="#d8bd89" d="M109 184c36-19 142-7 173-26 16-11-20-14-12-20-3 7 40 10 25 25-17 17-82 13-98 21Z"/><g fill="#244e3e"><path d="M300 180h7v-44h-7zM281 155l24-45 23 45h-11l19 18h-56l15-18zM348 174h6v-31h-6zM335 154l16-33 19 33h-9l14 13h-47l13-13zM393 176h5v-24h-5zM382 157l14-24 13 24h-6l9 12h-34l9-12z"/></g>',
  forest: '<circle cx="262" cy="53" r="32" fill="#d8d0a0"/><path fill="#647d67" d="M0 140 50 75l36 37 37-53 53 63 54-35 64 31 56-41 70 63v47H0Z"/><path fill="#446753" d="M0 152q90-58 163-16 80 42 172-9l85 23v37H0Z"/><g fill="#25483e"><path d="m30 36 29 59H49l26 49H57l22 34H0l18-34H3l18-49H7zM111 78l26 43h-12l23 47H75l24-47H85zM352 36l28 63h-16l31 47h-19l26 35h-95l24-35h-14l27-47h-17zM406 75l28 51h-13l15 35h-52l14-35h-12z"/></g><path fill="#658675" d="M113 185q57-21 105-16 53 5 79-14-13 19-70 26l-20 5Z"/><g fill="#ebd69b"><circle cx="151" cy="139" r="2"/><circle cx="222" cy="123" r="2"/><circle cx="280" cy="150" r="2"/><circle cx="315" cy="114" r="2"/></g>',
  mine: '<path fill="#73818a" d="M0 143 84 59l44 32 56-60 65 50 55-27 116 79v54H0Z"/><path fill="#53646b" d="m0 151 119-39 65-81-16 81 46-14 35-17 45 17 10-44 116 79v54H0Z"/><path fill="#334a50" d="m0 161 76-21 54 14 66-49 42-10 69 50 113-12v54H0Z"/><path fill="#283b42" d="m175 186 25-47 40-23 39 35 13 35Z"/><path fill="#1a2e34" d="m200 186 16-39 22-17 24 25 12 31Z"/><g fill="#a6c7d0"><path d="m125 169 7-19 8 19-6 11zm14 8 8-23 9 16-7 12zm165-5 9-19 9 20-9 10z"/></g>',
  hill: '<circle cx="300" cy="58" r="30" fill="#e6d9a6"/><circle cx="313" cy="48" r="29" fill="#4e6175"/><g fill="#f3dead"><path d="m71 28 2 7 7 2-7 2-2 7-2-7-7-2 7-2zm119 39 2 7 7 2-7 2-2 7-2-7-7-2 7-2zm166 28 2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/><circle cx="117" cy="69" r="2"/><circle cx="226" cy="28" r="1.5"/><circle cx="380" cy="29" r="2"/></g><path fill="#6e798d" d="M0 136q95-15 153 13 40 18 111-37 57-39 156 14v61H0Z"/><path fill="#485d73" d="M0 145q81-7 152 17 80 19 151-29 43-24 117-5v59H0Z"/><path fill="#304c5a" d="M0 171q76-23 162-3 46 11 138-15t120 1v33H0Z"/>',
};

export function landscape(id) {
  return `<svg class="landscape ${id}" viewBox="0 0 420 184" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${landscapes[id]}</svg>`;
}
