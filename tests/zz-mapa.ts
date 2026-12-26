import { city } from './rua.ts'
import { wholeCity, tiles, read } from './cidade.ts'
import { benches } from '../src/street.ts'
import { closest } from '../src/collision.ts'
import { height, ground } from '../src/relief.ts'
import type { Point } from '../src/types.ts'
const map = wholeCity(), { walls, street } = city(map)
const placa = ([x,y]: Point) => { let b=28,n='Centro'; for (const s of map.streets) for (const l of s.l) for (let i=1;i<l.length;i++){const [cx,cy]=closest([...l[i-1],...l[i]] as any,x,y);const d=Math.hypot(x-cx,y-cy); if(d<b)[b,n]=[d,s.n]} return `${n} (${b.toFixed(1)})` }
const ate = (a: Point, b: Point, r=0.45) => {
  const S=0.5, k=(i:number,j:number)=>i+','+j, st:[number,number]=[Math.round(a[0]/S),Math.round(a[1]/S)], g:[number,number]=[Math.round(b[0]/S),Math.round(b[1]/S)]
  const from=new Map<string,string|null>([[k(...st),null]]); let q=[st]; 
  while(q.length){ const n:[number,number][]=[]; for(const [i,j] of q){ if(Math.hypot(i-g[0],j-g[1])<=1.5){ const p:string[]=[]; let c:string|null=k(i,j); while(c){p.unshift(c);c=from.get(c)!} return p.map(s=>s.split(',').map(v=>+v*S) as Point) }
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){const u=i+di,v=j+dj,kk=k(u,v); if(from.has(kk)||Math.hypot(u*S-a[0],v*S-a[1])>400)continue; if(walls.clearance(u*S,v*S,r)<r)continue; from.set(kk,k(i,j)); n.push([u,v])}} q=n }
  return null }
const P: Record<string,Point> = { mercado:[-271.4,300.5], marlene:[50,359.5], tendas:[73,327], rosario:[42,525], pedra1:[10,280], pedra2:[30,250], pedra3:[-5,255], didi:[21,265] }
for (const [n,p] of Object.entries(P)) { const c=ate(P.marlene,p); console.log(n,p,'folga',walls.clearance(...p,3).toFixed(2),'placa',placa(p),'alt',height(...p).toFixed(1), ground(...p).toFixed(1),'caminho', c? (c.length/2)+' m(manhattan)':'NAO') }

if (process.argv[2]==='p') {
 console.log(benches(street.items).map((b:any)=>({...b,d:Math.hypot(b.x-50,b.y-359.5)})).filter((b:any)=>b.d<60).sort((a:any,b:any)=>a.d-b.d).slice(0,12))
 for (const p of [[43,517.3],[44.5,520],[41.5,515],[74.5,330.5],[73,329],[72.6,331.2]] as Point[]) console.log(p,walls.clearance(...p,3).toFixed(2),placa(p),height(...p).toFixed(1))
 const c=ate([73,327],[42,515.5]); console.log(c?.length, c?.filter((_,i)=>i%12===0).map(p=>`${p} ${placa(p)}`).join('\n'))
 process.exit() }
import { type } from 'node:os'
// alcançáveis de Marlene
const S=0.5, seen=new Set<string>(); let q:[number,number][]=[[100,719]]; seen.add('100,719')
while(q.length){const n:[number,number][]=[];for(const [i,j] of q)for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){const u=i+di,v=j+dj,k=u+','+v;if(seen.has(k)||Math.abs(u*S-20)>180||v*S<200||v*S>620)continue;if(walls.clearance(u*S,v*S,.45)<.45)continue;seen.add(k);n.push([u,v])}q=n}
const [cx,cy]=[Number(process.argv[2]??42),Number(process.argv[3]??525)], R=Number(process.argv[4]??40)
for(let y=cy+R;y>=cy-R;y-=2){let s='';for(let x=cx-R;x<=cx+R;x+=1){const k=Math.round(x/S)+','+Math.round(y/S);s+=seen.has(k)?(Math.abs(x-cx)<1&&Math.abs(y-cy)<2?'O':'.'):walls.clearance(x,y,.45)<.45?'#':' '}console.log(String(Math.round(y)).padStart(4),s)}
