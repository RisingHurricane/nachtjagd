'use strict';

export const HOUSE_PLASTER = ['#d8cbb6', '#c2b5a2', '#d9d5cd', '#b9b8b2', '#c9c0b3', '#a6a6a1', '#e2d9ca', '#b4aa9c'];

export function plasterIndex(id) {
  // In einer zusammenhängenden Häuserzeile bekommt jedes Nachbarpaar verschiedene Töne.
  return (id*5+(id>>>3)*2)&7;
}

export function housePlaster(id) {
  return HOUSE_PLASTER[plasterIndex(id)];
}
