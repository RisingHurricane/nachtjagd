'use strict';

import {createWinterQuarter, prepareWinterQuarter} from './quarter/winter-quarter.js?v=40';
import {HOUSE_PLASTER, plasterIndex} from './quarter/house-palette.js';
import * as candles from './indoor-candles.js?v=40';

globalThis.NachtjagdWinterQuarter={createWinterQuarter,prepareWinterQuarter,HOUSE_PLASTER,plasterIndex};
globalThis.NachtjagdCandles=candles;
import('./blockout.js?v=40').catch(error=>{
  console.error('Spielwelt konnte nicht geladen werden:',error);
  const notice=document.querySelector('#error');
  notice.hidden=false;
  notice.textContent='Die Spielwelt konnte nicht geladen werden.';
});
