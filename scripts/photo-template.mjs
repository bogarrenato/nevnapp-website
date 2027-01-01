/**
 * Daily nameday photo for the Facebook feed (1080×1350, 4:5). The name has to be
 * readable on a phone without opening the post, so it gets the most space.
 * Shares the data, weekday theme and fonts of the reel (reel-template.mjs).
 */
import { INK, LAV, MUTED, PAPER, esc, flower, fontFaces } from './reel-template.mjs';

export const PHOTO_SIZE = { width: 1080, height: 1350 };
const MAX_OTHER_NAMES = 6;

export function renderPhotoHtml({ data, theme, fontsDir, iconSrc }) {
  const names = data.displayNames;
  const nameLines = names.map((name, index) => {
    const isLast = index === names.length - 1;
    const joiner = names.length > 1 && isLast ? '<i>és</i> ' : '';
    const comma = index < names.length - 2 ? ',' : '';
    return `<div>${joiner}${esc(name)}${comma}</div>`;
  }).join('');
  const others = data.secondaryNames.slice(0, MAX_OTHER_NAMES).join(', ');
  const accentText = theme.accent === '#FFC857' ? INK : '#FFFFFF';

  return `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<title>NévnapTárX napi kép – ${esc(data.dateLabel)}</title>
<style>
${fontFaces(fontsDir)}
html,body{margin:0}
body{position:relative;width:${PHOTO_SIZE.width}px;height:${PHOTO_SIZE.height}px;overflow:hidden;background:${theme.ground};color:${theme.on};font-family:'Geist',system-ui,sans-serif}
i{font-family:'Instrument Serif',serif;font-style:italic;font-weight:400}
.at{position:absolute}
.cal{left:80px;top:96px;width:330px;height:370px;transform:rotate(-4deg)}
.cal div{box-sizing:border-box}
.leaf{position:absolute;inset:0;border-radius:36px}
#text{left:80px;top:540px;width:920px;height:560px;display:flex;flex-direction:column;justify-content:center}
#name{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-stretch:78%;line-height:.96;letter-spacing:-.012em;white-space:nowrap}
#name div{width:max-content}
#name i{font-size:.62em;letter-spacing:0}
</style>
</head>
<body>
<div class="at" style="left:500px;top:-250px">${flower(860, theme.deep, theme.ground)}</div>

<div class="at cal">
  <div class="leaf" style="background:${LAV};transform:rotate(7deg) translate(12px,4px)"></div>
  <div class="leaf" style="background:${PAPER};overflow:hidden;color:${INK};text-align:center">
    <div style="height:88px;background:${INK};color:${PAPER};padding-top:30px;font-weight:700;font-size:32px;letter-spacing:.1em">${esc(data.monthUpper)}</div>
    <div style="margin-top:22px;font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:212px;line-height:.9;letter-spacing:-.04em">${esc(data.day)}</div>
    <div style="font-weight:600;font-size:32px;color:${MUTED}">${esc(data.weekday)}</div>
  </div>
  <div class="at" style="left:76px;top:-20px;width:18px;height:54px;border-radius:9px;background:${PAPER}"></div>
  <div class="at" style="right:76px;top:-20px;width:18px;height:54px;border-radius:9px;background:${PAPER}"></div>
</div>

<div class="at" id="text">
  <i style="font-size:92px;line-height:1.1">Boldog névnapot,</i>
  <div id="name">${nameLines}</div>
  ${others ? `<div style="margin-top:28px;font-weight:550;font-size:38px;line-height:1.3;text-wrap:balance">Ma ünnepel még: ${esc(others)}</div>` : ''}
</div>

<div class="at" style="left:0;right:0;bottom:0;height:190px;padding:0 80px;box-sizing:border-box;background:${INK};color:${PAPER};display:flex;align-items:center;justify-content:space-between">
  <div style="font-weight:650;font-size:48px;line-height:1.2;text-wrap:balance">Te kit köszöntesz fel ma?</div>
  <div style="display:flex;align-items:center;gap:16px">
    <img src="${iconSrc}" alt="" style="width:84px;height:84px;border-radius:20px">
    <div style="padding:16px 28px;border-radius:40px;background:${theme.accent};color:${accentText};font-weight:650;font-size:34px">nevnap.app</div>
  </div>
</div>

<script>
// As large as fits: the widest name fills the line, the whole block its box.
window.__ready = document.fonts.load("800 100px 'Bricolage Grotesque'", 'őűá').then(() => document.fonts.ready).then(() => {
  const box = document.querySelector('#text');
  const name = document.querySelector('#name');
  let size = 300;
  const overflows = () => box.scrollHeight > box.clientHeight || [...name.children].some((line) => line.offsetWidth > box.clientWidth);
  do { size -= 4; name.style.fontSize = size + 'px'; } while (overflows() && size > 40);
});
</script>
</body>
</html>`;
}
