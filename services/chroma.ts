/** Aimon's image bridge accepts PNG but currently does not forward a
 * transparent-background option. Pick a contrasting, reproducible solid.
 * Only these saturated surrounds (and white paper) qualify for masking. */
export const chroma = [
  { rgb: [0, 255, 0], hex: '#00FF00', name: '纯绿', avoid: /绿|青|碧|翠|竹|薄荷|橄榄|松石|green|lime/i },
  { rgb: [255, 0, 255], hex: '#FF00FF', name: '洋红', avoid: /粉|紫|玫|红|桃|绯|magenta|purple|pink/i },
  { rgb: [0, 78, 255], hex: '#004EFF', name: '亮蓝', avoid: /蓝|靛|青|海|blue/i },
];
export function plainBackdrop(look: string) {
  const key = chroma.find((x) => !x.avoid.test(look)) ?? chroma[0];
  return (
    '用一整块与角色形成强烈反差的' +
    key.name +
    '（' +
    key.hex +
    '）作为背景，一直铺到画布四边，均匀无纹理。背景不可有投影、渐变、光晕、白边或棋盘格。人物颜色保持原样，发丝与衣角边缘清晰，不要让背景色染上人物。'
  );
}
