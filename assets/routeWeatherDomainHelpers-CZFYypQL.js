import{_ as e}from"./game-data-system-C-4kOmk9.js";function t(e){if(!e)return``;let t=e.toLowerCase();return t===`poder`||t===`power`?`power`:t===`unión`||t===`union`?`union`:t}function n(e,n){return!e||e===`none`?!1:t(e)===t(n)}function r(e,t=3){if(e===0)return{rows:0,cols:0,totalSlots:0};let n=Math.max(3,t),r=Math.ceil(Math.sqrt(e));r>n&&(n=r);let i=Math.ceil(e/n);return i<2&&e>0&&(i=2),{rows:i,cols:n,totalSlots:i*n}}function i(e){return!e||!e.wild||Object.keys(e.wild).length===0?!1:![`pallet_town`,`viridian_city`,`pewter_city`,`cerulean_city`,`vermilion_city`,`lavender_town`,`celadon_city`,`fuchsia_city`,`saffron_city`,`cinnabar_island`].includes(e.id)&&!e.id.includes(`gym`)&&!e.id.includes(`league`)}var a=24,o=30,s=24;function c(e){return`REGLAS DE EXTORSISÓN:

1. Al extorsionar una ruta, tomarás control de ella por las próximas ${a} horas.
2. Los pesos (₽) ganados contra entrenadores (NPCs) en esta ruta se multiplicarán por x1.5.
3. Solo puedes extorsionar una ruta a la vez.

¿Quieres extorsionar la ${e.toUpperCase()} hoy?`}function l(e){return`REGLAS DE RUTA OFICIAL:

1. La Ruta Oficial te permite declarar una zona de patrullaje especial.
2. Durante los próximos ${o} minutos, cada combate ganado aquí otorgará +1 punto de Reputación.
3. Solo puedes marcar una ruta oficial una vez cada ${s} horas.

¿Quieres marcar la ${e.toUpperCase()} como tu Ruta Oficial?`}function u(t,n){if(!t?.weather||!n)return null;let r=t.weather[n];if(r)return r;let i=e(n);return i&&t.weather[i]?t.weather[i]??null:null}export{l as a,c as i,r as n,i as o,n as r,u as t};