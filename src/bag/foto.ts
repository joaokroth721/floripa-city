// A foto do armário do Caio: dois meninos de costas, sentados na porteira da fazenda, em cores desbotadas. Miolo de um SVG de 400 x 400.

/** Araucária: o tronco fino e a copa em taça. x, y: o pé; s: tamanho. */
const pinheiro = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})" fill="#4d5a3c"><path d="M-3 0 -2-92H2L3 0Z" fill="#5d4a38"/><path d="M-46-104C-30-88 30-88 46-104 34-98 22-98 14-101-6-96-24-98-46-104Z"/><path d="M-37-119C-22-102 22-102 37-119 24-112-20-112-37-119Z"/><path d="M-25-133C-12-116 12-116 25-133 14-125-12-125-25-133Z"/></g>`

/** Um menino de costas, da cintura para cima. x, y: onde ele se senta; s: tamanho. */
const menino = (x: number, y: number, s: number, camisa: string, listra: string, cabelo: string) => `<g transform="translate(${x} ${y}) scale(${s})">
  <path d="M-27 6C-29-22-32-48-24-60-14-68 14-68 24-60 32-48 29-22 27 6Z" fill="${camisa}"/><path d="M-28-42H28M-29-24H29M-28-6H28M-13-63V5M13-63V5" stroke="${listra}" stroke-width="4" opacity=".55"/>
  <path d="M-8-60V-74H8V-60Q0-55-8-60Z" fill="#b98562"/><ellipse cx="-20" cy="-88" rx="4" ry="6" fill="#b98562"/><ellipse cx="20" cy="-88" rx="4" ry="6" fill="#b98562"/>
  <path d="M-20-86C-23-116 23-116 20-86 19-74 10-68 0-68-10-68-19-74-20-86Z" fill="${cabelo}"/><path d="M-6-107C-14-100-14-84-10-74M4-109C12-98 12-86 8-74" fill="none" stroke="#fff" stroke-width="1.5" opacity=".14"/></g>`

export const FOTO = `<defs><linearGradient id="foto-ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9bcbb"/><stop offset="1" stop-color="#f2dfb8"/></linearGradient><clipPath id="foto-corte"><path d="M22 22H378V336H22Z"/></clipPath></defs>
<path d="M2 4H398V396H2Z" fill="#f4eddc"/><g clip-path="url(#foto-corte)"><path d="M22 22H378V336H22Z" fill="url(#foto-ceu)"/><circle cx="300" cy="118" r="20" fill="#fff3cf" opacity=".85"/>
<path d="M22 178C80 146 130 160 184 172 240 148 310 142 378 168V336H22Z" fill="#a3aa86"/><path d="M22 204C90 176 170 206 230 196 290 186 330 184 378 200V336H22Z" fill="#8b9668"/>${pinheiro(78, 200, 0.62)}${pinheiro(112, 196, 0.45)}${pinheiro(338, 208, 0.95)}
<path d="M22 238C120 220 260 232 378 224V336H22Z" fill="#9c9a5f"/><path d="M168 232C188 252 196 290 176 336H262C252 296 226 258 196 230Z" fill="#c9ad7e"/>
<path d="M22 262H60M340 262H378M22 296H60M340 296H378" stroke="#6d5744" stroke-width="3"/>
${menino(166, 250, 1.12, '#5f7f8c', '#dfe3d8', '#3a281e')}${menino(243, 251, 0.84, '#b4573f', '#f0d9b0', '#4a3222')}
<path d="M188 189C206 180 226 184 246 200" fill="none" stroke="#5f7f8c" stroke-width="17" stroke-linecap="round"/><circle cx="253" cy="205" r="8" fill="#b98562"/>
<g fill="#7a5c41"><path d="M56 222H74V336H56ZM326 222H344V336H326Z" fill="#5f4733"/><path d="M70 246H330V260H70ZM70 272H330V284H70ZM70 298H330V310H70Z"/><path d="M74 312 318 248 326 256 80 322Z" fill="#6b4f37"/></g>
<path d="M22 336V322C60 312 80 326 110 318 150 326 200 316 250 324 300 314 340 326 378 316V336Z" fill="#7f8450"/><path d="M22 22H378V336H22Z" fill="#c98a3c" opacity=".13"/></g>
<path d="M330 4 398 62V4Z" fill="#e3d8bf"/><path d="M330 4 398 62 344 50Z" fill="#fffaf0"/>`
