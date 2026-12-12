import fs from 'fs';
const g=JSON.parse(fs.readFileSync('/tmp/sk/geo-out.json'));
const M=JSON.parse(fs.readFileSync('/tmp/sk/map.json'));
const C=Object.fromEntries(M.continents.map(c=>[c.id,c]));
const T=Object.fromEntries(M.territories.map(t=>[t.id,t]));
const light=(hex,a)=>{const n=parseInt(hex.slice(1),16);const m=x=>Math.round(x+(255-x)*a);return `rgb(${m(n>>16)},${m(n>>8&255)},${m(n&255)})`;};
function content(k,hide){let s='';
for(const [id,t] of Object.entries(g.territories)) s+=`<path d="${t.d}" fill="${light(C[T[id].continent].color,0.45)}" stroke="#fff" stroke-width="${1.6*k}" stroke-linejoin="round" fill-rule="evenodd"/>`;
for(const [c,d] of Object.entries(g.continents)) s+=`<path d="${d}" fill="none" stroke="${C[c].color}" stroke-width="${2.2*k}" stroke-linejoin="round"/>`;
for(const l of g.links){ if(l.type==='land'||l.type==='train')continue; const [[x1,y1],[x2,y2]]=l.p;
  if(l.type==='bridge'){ // extend bridge a little into both sides
    const dx=x2-x1,dy=y2-y1,L=Math.hypot(dx,dy)||1,e=5*k; const ax=x1-dx/L*e,ay=y1-dy/L*e,bx=x2+dx/L*e,by=y2+dy/L*e;
    s+=`<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#4a3b2e" stroke-width="${5.5*k}" stroke-linecap="butt"><title>${l.name}</title></line><line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#e8dcc0" stroke-width="${2*k}"/>`;}
  else { const mx=(x1+x2)/2+ (y2-y1)*0.15, my=(y1+y2)/2-(x2-x1)*0.15;
    s+=`<path d="M${x1},${y1} Q${mx},${my} ${x2},${y2}" fill="none" stroke="#fff" stroke-width="${2.2*k}" stroke-dasharray="${6*k} ${5*k}"/>`;}
}
for(const [id,t] of Object.entries(g.territories)){ const c=C[T[id].continent].color;
  s+=`<circle cx="${t.x}" cy="${t.y}" r="${11*k}" fill="${c}" stroke="#fff" stroke-width="${2*k}"/><text x="${t.x}" y="${t.y+3.8*k}" font-size="${10.5*k}" font-weight="700" fill="#fff" text-anchor="middle">3</text>`;
  if(!hide.includes(id))s+=`<text x="${t.x}" y="${t.y+22*k}" font-size="${9*k}" font-weight="600" fill="#222" text-anchor="middle" stroke="#fff" stroke-width="${2.6*k}" paint-order="stroke" stroke-linejoin="round">${T[id].name}</text>`;}
return s;}

const [,,VW,VH0]=g.viewBox; const TOP=70, VH=VH0+TOP+10;
let s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW+340} ${VH}" width="${(VW+340)*1.6}" height="${VH*1.6}" font-family="Helvetica, Arial, sans-serif">
<rect width="${VW+340}" height="${VH}" fill="#a9cfe4"/><rect x="${VW}" width="340" height="${VH}" fill="#f4f1ea"/>
<g transform="translate(0,${TOP})">
<path d="${g.land}" fill="#e9e4d6" stroke="#c9c1aa" stroke-width=".6" fill-rule="evenodd"/>`;
s+=content(1,['A1','A2','A3','A4','A5','B1','B2','B3','B4','B5']);
{const a=g.territories.F6,b=g.territories.D5; const rail=(d)=>`<path d="${d}" fill="none" stroke="#2b2b2b" stroke-width="5"/><path d="${d}" fill="none" stroke="#fff" stroke-width="2.4" stroke-dasharray="5 4"/>`;
 const da=`M${a.x-12},${a.y} C${a.x-80},${a.y-10} 60,${a.y-60} 0,${a.y-70}`; const db=`M${b.x+12},${b.y} C${b.x+80},${b.y+10} 940,${b.y-40} 1000,${b.y-50}`;
 s+=rail(da)+rail(db);
 const tag=(x,y,anchor,txt)=>`<text x="${x}" y="${y}" font-size="10" font-weight="700" fill="#2b2b2b" text-anchor="${anchor}" stroke="#fff" stroke-width="3" paint-order="stroke">${txt}</text>`;
 s+=tag(6,a.y-80,'start','🚆 Runtåget → Gärdet')+tag(994,b.y-60,'end','Stadshagen ← Runtåget 🚆');}
const IX=420,IY=275,IW=180,IH=150,IS=1.8;
s+=`<rect x="${IX}" y="${IY}" width="${IW}" height="${IH}" fill="none" stroke="#173a52" stroke-width="1.2" stroke-dasharray="4 3"/>`;
s+=`</g><text x="18" y="34" font-size="24" font-weight="700" fill="#173a52">Broslaget – kartskiss</text><text x="18" y="54" font-size="12" fill="#173a52">Stockholms innerstad · 43 områden · 6 kontinenter · stränder från Stockholms stads öppna data (CC0)</text>`;
const OX=VW+8,OY=80; s+=`<rect x="${OX-3}" y="${OY-3}" width="${IW*IS+6}" height="${IH*IS+24}" rx="6" fill="#fff"/><svg x="${OX}" y="${OY}" width="${IW*IS}" height="${IH*IS}" viewBox="${IX} ${IY} ${IW} ${IH}"><rect x="${IX}" y="${IY}" width="${IW}" height="${IH}" fill="#a9cfe4"/><path d="${g.land}" fill="#e9e4d6" fill-rule="evenodd"/>${content(0.5,[])}</svg><rect x="${OX}" y="${OY}" width="${IW*IS}" height="${IH*IS}" fill="none" stroke="#173a52" stroke-width="1.2"/><text x="${OX+4}" y="${OY+IH*IS+15}" font-size="11" font-weight="700" fill="#173a52">Förstoring: City och Gamla stan</text>`;
// legend
const X0=VW+5,Y0=OY+IH*IS+40; s+=`<rect x="${X0}" y="${Y0}" width="330" height="160" rx="8" fill="#fff" opacity=".93"/><text x="${X0+10}" y="${Y0+18}" font-size="12" font-weight="700">Kontinenter (bonus)</text>`;
M.continents.forEach((c,i)=>{const y=Y0+36+(i%3)*19, x=X0+12+Math.floor(i/3)*160; s+=`<rect x="${x}" y="${y-9}" width="11" height="11" rx="2" fill="${light(c.color,.45)}" stroke="${c.color}" stroke-width="1.5"/><text x="${x+16}" y="${y}" font-size="10.5">${c.name.replace("&","&amp;")} +${c.bonus}</text>`;});
let ly=Y0+112; s+=`<line x1="${X0+12}" y1="${ly}" x2="${X0+42}" y2="${ly}" stroke="#4a3b2e" stroke-width="5.5"/><line x1="${X0+12}" y1="${ly}" x2="${X0+42}" y2="${ly}" stroke="#e8dcc0" stroke-width="2"/><text x="${X0+48}" y="${ly+4}" font-size="10.5">Bro</text>`;
s+=`<line x1="${X0+90}" y1="${ly}" x2="${X0+120}" y2="${ly}" stroke="#7fb0cc" stroke-width="2.2" stroke-dasharray="6 5"/><text x="${X0+126}" y="${ly+4}" font-size="10.5">Färja</text>`;
s+=`<path d="M${X0+12},${ly+22} L${X0+42},${ly+22}" stroke="#2b2b2b" stroke-width="5"/><path d="M${X0+12},${ly+22} L${X0+42},${ly+22}" stroke="#fff" stroke-width="2.4" stroke-dasharray="5 4"/><text x="${X0+48}" y="${ly+26}" font-size="10.5">Tåg (Stadshagen–Gärdet)</text>`;
s+=`<circle cx="${X0+182}" cy="${ly}" r="9" fill="#666" stroke="#fff" stroke-width="1.5"/><text x="${X0+182}" y="${ly+3.5}" font-size="9" fill="#fff" font-weight="700" text-anchor="middle">3</text><text x="${X0+196}" y="${ly+4}" font-size="10.5">Trupper</text>`;
s+=`</svg>`;
fs.writeFileSync('/mnt/project-files/broslaget/skiss/kartskiss.svg',s);
console.log(VW,VH);
