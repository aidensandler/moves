/** Top-down vehicle icons drawn on a canvas (no sprite sheet or fonts needed), pointing north so they can be
 *  rotated to the direction of travel. A car per colour class, and a yellow school bus for children-only rides. */
const PR = 2;   // draw at 2x for crisp icons on retina screens

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
export function drawCar(color: string): HTMLCanvasElement {
  const W = 22, H = 38; const cv = document.createElement('canvas'); cv.width = W * PR; cv.height = H * PR; const c = cv.getContext('2d')!; c.scale(PR, PR);
  c.fillStyle = '#000'; [[1, 7], [W - 5, 7], [1, H - 13], [W - 5, H - 13]].forEach(([x, y]) => { rr(c, x, y, 4, 7, 1.5); c.fill(); });   // wheels
  rr(c, 3, 1.5, W - 6, H - 3, 6); c.fillStyle = color; c.fill(); c.lineWidth = 1.6; c.strokeStyle = '#000'; c.stroke();              // body
  c.fillStyle = 'rgba(0,0,0,.78)'; rr(c, 5.5, 9, W - 11, 7, 2.5); c.fill();                                                          // windshield
  rr(c, 6, H - 12, W - 12, 5, 2); c.fill();                                                                                          // rear window
  c.fillStyle = 'rgba(255,255,255,.35)'; rr(c, 6.5, 18, W - 13, 8, 2); c.fill();                                                    // roof shine
  c.fillStyle = '#FFF6C8'; c.fillRect(5, 2.5, 3, 2); c.fillRect(W - 8, 2.5, 3, 2);                                                   // headlights
  return cv;
}
export function drawBus(): HTMLCanvasElement {
  const W = 24, H = 58; const cv = document.createElement('canvas'); cv.width = W * PR; cv.height = H * PR; const c = cv.getContext('2d')!; c.scale(PR, PR);
  c.fillStyle = '#000'; [[1, 9], [W - 5, 9], [1, H - 15], [W - 5, H - 15]].forEach(([x, y]) => { rr(c, x, y, 4, 8, 1.5); c.fill(); });
  rr(c, 3, 1.5, W - 6, H - 3, 4); c.fillStyle = '#FFC20E'; c.fill(); c.lineWidth = 1.6; c.strokeStyle = '#000'; c.stroke();
  c.fillStyle = '#000'; c.fillRect(3.8, 6, W - 7.6, 2);                                     // front bumper stripe
  c.fillStyle = 'rgba(0,0,0,.8)'; rr(c, 5.5, 9, W - 11, 6, 2); c.fill();                     // windshield
  c.fillStyle = 'rgba(0,0,0,.55)'; for (let y = 18; y < H - 8; y += 6) { c.fillRect(4.6, y, 3, 4); c.fillRect(W - 7.6, y, 3, 4); }   // side windows
  c.fillStyle = '#E2231A'; c.beginPath(); c.arc(W / 2, H - 6, 2.2, 0, 7); c.fill();          // stop light
  return cv;
}
export const iconUrl = (cv: HTMLCanvasElement) => cv.toDataURL('image/png');
export const ICON_PR = PR;
