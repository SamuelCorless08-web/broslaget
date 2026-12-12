import fs from 'fs';
const g=JSON.parse(fs.readFileSync('/tmp/sk/geo-out.json'));
const M=JSON.parse(fs.readFileSync('/tmp/sk/map.json'));
const key=(a,b)=>[a,b].sort().join('-');
const drop=new Set(['B1-C2','B4-D3','B5-D3','C1-C5','D1-D4','D3-D5','E1-E3','E2-E4','F1-F4','F2-F6','F3-F5','G3-G5','G3-G6','G5-G8']);
const add=[['B1','C3'],['B5','D2'],['F4','F6'],['G2','G6'],['G6','G7']];
const gl=Object.fromEntries(g.links.map(l=>[key(l.a,l.b),l]));
const r1=v=>Math.round(v*10)/10;
let links=M.links.filter(l=>!drop.has(key(l.a,l.b))).map(l=>{const o={a:l.a,b:l.b,type:l.type}; if(l.name)o.name=l.name; const p=gl[key(l.a,l.b)]?.p; if(p&&l.type!=='land')o.p=p.map(q=>q.map(r1)); return o;});
for(const [a,b] of add) links.push({a,b,type:'land'});
const territories=M.territories.map(t=>({id:t.id,name:t.name,continent:t.continent,x:g.territories[t.id].x,y:g.territories[t.id].y,d:g.territories[t.id].d}));
const N={}; for(const l of links){(N[l.a]??=[]).push(l.b);(N[l.b]??=[]).push(l.a);}
for(const t of territories) if((N[t.id]||[]).length<2) console.log('FEW',t.id,N[t.id]);
// connectivity
const seen=new Set(['A1']),q=['A1'];while(q.length){for(const n of N[q.pop()])if(!seen.has(n)){seen.add(n);q.push(n);}} console.log('connected',seen.size);
const MAP={viewBox:g.viewBox,land:g.land,continentOutlines:g.continents,continents:M.continents,territories,links};
const js=`// Kartdata för Broslaget. Stränder och stadsdelsgränser: Stockholms stads öppna data (CC0),
// via github.com/krasch/stockholm-stadsdelar. Områdena är uppdelade med skiss/verktyg/build.py.
// Koordinater i SVG-systemet viewBox ${g.viewBox.join(' ')}.
export const MAP = ${JSON.stringify(MAP)};

export const TERRITORY = Object.fromEntries(MAP.territories.map(t => [t.id, t]));
export const CONTINENT = Object.fromEntries(MAP.continents.map(c => [c.id, c]));
export const NEIGHBORS = Object.fromEntries(MAP.territories.map(t => [t.id, []]));
for (const l of MAP.links) { NEIGHBORS[l.a].push(l.b); NEIGHBORS[l.b].push(l.a); }
`;
fs.writeFileSync('/mnt/project-files/broslaget/shared/map.js',js);
console.log('bytes',js.length,'links',links.length);
