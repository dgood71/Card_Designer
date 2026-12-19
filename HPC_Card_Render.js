// HPC_Card_Render.js - shared card drawing for the HPC Blitz 1200 card pages.
// Keep this file in the same folder as HPC_Blitz_Card_Maker.html and HPC_Blitz_Card_Print.html; both load it (after
// HPC_Card_Data.js and HPC_Card_Extras.js) so every page draws exactly the same card. It holds the PDF writer, the
// card template, scales and formulas, card states (DSD records, extras, saved designs),
// the card finder's search, and the SVG drawing. PAGE_VERSION below is the card version printed on every card.
// The drawing functions read the global S (the card being drawn); withCard(state, fn) draws another card.

// ---------- PDF export ----------
// Converts the card SVG this page draws into a true vector PDF, entirely in the browser (works offline).
// It understands the SVG features these pages use: g/transform, path (M L H V C A Z), line, rect, circle,
// text (rotate, anchor, bold, letter-spacing), textPath along a path, and embedded images.
// Fonts are the PDF built-in Helvetica / Helvetica-Bold, which have the same widths as Arial.
// svgText may be one SVG or an array of them (one PDF page each); each page takes its size from its SVG's viewBox.
async function svgToPdf(svgText, title){
  const N=v=>{let s=(+v).toFixed(4).replace(/\.?0+$/,""); return s==="-0"||s===""?"0":s;};
  const ctx=document.createElement("canvas").getContext("2d");
  const width=(s,size,bold,ls)=>{ctx.font=`${bold?"bold ":""}1000px Arial, Helvetica, sans-serif`; return ctx.measureText(s).width/1000*size+(ls||0)*s.length;};
  const WIN={0x2013:0x96,0x2014:0x97,0x2018:0x91,0x2019:0x92,0x201C:0x93,0x201D:0x94,0x2022:0x95,0x2026:0x85,0x20AC:0x80};
  const pdfStr=s=>"("+[...s].map(ch=>{let c=ch.codePointAt(0); c=c<128||(c>=160&&c<256)?c:(WIN[c]||63);
    if(c===40||c===41||c===92) return "\\"+String.fromCharCode(c);
    return c<32||c>126?"\\"+c.toString(8).padStart(3,"0"):String.fromCharCode(c);}).join("")+")";
  const col=v=>{ if(!v||v==="none") return null; let h=v.trim().replace("#",""); if(h.length===3) h=h.split("").map(c=>c+c).join("");
    if(!/^[0-9a-f]{6}$/i.test(h)) return "0 0 0"; return [0,2,4].map(i=>N(parseInt(h.substr(i,2),16)/255)).join(" "); };
  const tfOps=tf=>{ const o=[]; for(const [,fn,args] of tf.matchAll(/(\w+)\(([^)]*)\)/g)){ const a=args.trim().split(/[\s,]+/).map(Number);
      if(fn==="translate") o.push(`1 0 0 1 ${N(a[0])} ${N(a[1]||0)} cm`);
      else if(fn==="scale") o.push(`${N(a[0])} 0 0 ${N(a.length>1?a[1]:a[0])} 0 0 cm`);
      else if(fn==="rotate"){ const r=a[0]*Math.PI/180,c=Math.cos(r),s=Math.sin(r),x=a[1]||0,y=a[2]||0;
        o.push(`1 0 0 1 ${N(x)} ${N(y)} cm`,`${N(c)} ${N(s)} ${N(-s)} ${N(c)} 0 0 cm`,`1 0 0 1 ${N(-x)} ${N(-y)} cm`); }
      else if(fn==="matrix") o.push(a.map(N).join(" ")+" cm"); }
    return o.join("\n"); };
  // SVG elliptical arc -> cubic Beziers (standard endpoint-to-centre conversion)
  function arcBez(x1,y1,rx,ry,phi,fa,fs,x2,y2){
    const ph=phi*Math.PI/180,cs=Math.cos(ph),sn=Math.sin(ph),dx=(x1-x2)/2,dy=(y1-y2)/2;
    const xp=cs*dx+sn*dy, yp=-sn*dx+cs*dy; rx=Math.abs(rx); ry=Math.abs(ry);
    const lam=xp*xp/(rx*rx)+yp*yp/(ry*ry); if(lam>1){rx*=Math.sqrt(lam);ry*=Math.sqrt(lam);}
    const num=Math.max(0,rx*rx*ry*ry-rx*rx*yp*yp-ry*ry*xp*xp), den=rx*rx*yp*yp+ry*ry*xp*xp;
    let k=den?Math.sqrt(num/den):0; if(fa===fs) k=-k;
    const cxp=k*rx*yp/ry, cyp=-k*ry*xp/rx, cx=cs*cxp-sn*cyp+(x1+x2)/2, cy=sn*cxp+cs*cyp+(y1+y2)/2;
    const ang=(ux,uy,vx,vy)=>Math.atan2(ux*vy-uy*vx,ux*vx+uy*vy);
    const t1=ang(1,0,(xp-cxp)/rx,(yp-cyp)/ry); let dt=ang((xp-cxp)/rx,(yp-cyp)/ry,(-xp-cxp)/rx,(-yp-cyp)/ry);
    if(!fs&&dt>0) dt-=2*Math.PI; else if(fs&&dt<0) dt+=2*Math.PI;
    const n=Math.max(1,Math.ceil(Math.abs(dt)/(Math.PI/4)-1e-9)), seg=dt/n, kk=4/3*Math.tan(seg/4), out=[];
    const P=a=>[cx+rx*Math.cos(a)*cs-ry*Math.sin(a)*sn, cy+rx*Math.cos(a)*sn+ry*Math.sin(a)*cs];
    const D=a=>[-rx*Math.sin(a)*cs-ry*Math.cos(a)*sn, -rx*Math.sin(a)*sn+ry*Math.cos(a)*cs];
    for(let i=0;i<n;i++){const a1=t1+i*seg,a2=a1+seg,p1=P(a1),p2=P(a2),d1=D(a1),d2=D(a2);
      out.push([p1[0]+kk*d1[0],p1[1]+kk*d1[1],p2[0]-kk*d2[0],p2[1]-kk*d2[1],p2[0],p2[1]]);}
    return out;
  }
  // Path data -> list of segments in absolute coordinates: ["M",x,y] ["L",x,y] ["C",x1,y1,x2,y2,x,y] ["Z"]
  function parsePath(d){
    const tok=d.match(/[MLHVCAZmlhvcaz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g)||[]; const segs=[]; let i=0,cmd="",x=0,y=0,sx=0,sy=0;
    const num=()=>+tok[i++];
    while(i<tok.length){
      if(/[a-z]/i.test(tok[i])) cmd=tok[i++];
      const rel=cmd===cmd.toLowerCase()&&cmd!=="z", C=cmd.toUpperCase(), ox=rel?x:0, oy=rel?y:0;
      if(C==="M"){x=ox+num();y=oy+num();sx=x;sy=y;segs.push(["M",x,y]);cmd=rel?"l":"L";}
      else if(C==="L"){x=ox+num();y=oy+num();segs.push(["L",x,y]);}
      else if(C==="H"){x=ox+num();segs.push(["L",x,y]);}
      else if(C==="V"){y=oy+num();segs.push(["L",x,y]);}
      else if(C==="C"){const a=[ox+num(),oy+num(),ox+num(),oy+num(),ox+num(),oy+num()];segs.push(["C",...a]);x=a[4];y=a[5];}
      else if(C==="A"){const rx=num(),ry=num(),ph=num(),fa=num(),fs=num(),x2=ox+num(),y2=oy+num();
        arcBez(x,y,rx,ry,ph,fa,fs,x2,y2).forEach(b=>segs.push(["C",...b]));x=x2;y=y2;}
      else if(C==="Z"){segs.push(["Z"]);x=sx;y=sy;}
      else throw new Error("Unsupported path command "+cmd);
    }
    return segs;
  }
  const segOps=segs=>segs.map(s=>s[0]==="M"?`${N(s[1])} ${N(s[2])} m`:s[0]==="L"?`${N(s[1])} ${N(s[2])} l`:s[0]==="C"?s.slice(1).map(N).join(" ")+" c":"h").join("\n");
  // Flatten a path to a polyline with running length, for laying text along it.
  function flatten(segs){ const pts=[]; let cur=[0,0];
    for(const s of segs){ if(s[0]==="M"||s[0]==="L"){cur=[s[1],s[2]];pts.push(cur);}
      else if(s[0]==="C"){const p0=cur;for(let t=1;t<=40;t++){const u=t/40,a=(1-u)**3,b=3*(1-u)**2*u,c=3*(1-u)*u*u,d=u**3;
        pts.push([a*p0[0]+b*s[1]+c*s[3]+d*s[5],a*p0[1]+b*s[2]+c*s[4]+d*s[6]]);}cur=[s[5],s[6]];}}
    const L=[0]; for(let i=1;i<pts.length;i++) L.push(L[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
    const at=dist=>{let i=1;while(i<pts.length-1&&L[i]<dist)i++;const a=pts[i-1],b=pts[i],t=(dist-L[i-1])/((L[i]-L[i-1])||1);
      return {x:a[0]+(b[0]-a[0])*t,y:a[1]+(b[1]-a[1])*t,ang:Math.atan2(b[1]-a[1],b[0]-a[0])};};
    return {len:L[L.length-1],at};
  }

  let defs={}, ops=[]; const images=[];   // defs and ops are per page; images are shared by all pages
  const INH=["fill","stroke","stroke-width","font-size","font-weight","text-anchor","letter-spacing"];
  function paint(s,kind){ const f=kind==="line"?null:col(s.fill??"#000"), k=col(s.stroke??"none");
    let pre=""; if(f) pre+=`${f} rg\n`; if(k) pre+=`${k} RG\n${N(s["stroke-width"]??1)} w\n`;
    return {pre,op:f&&k?"B":f?"f":k?"S":"n"}; }
  function textOps(el,s){
    const size=+(s["font-size"]||16), bold=/bold|[6-9]00/.test(s["font-weight"]||""), font=bold?"/F2":"/F1", ls=+(s["letter-spacing"]||0);
    const fill=col(s.fill??"#000")||"0 0 0", tp=el.querySelector("textPath");
    ops.push("q"); const tf=el.getAttribute("transform"); if(tf) ops.push(tfOps(tf));
    ops.push(`${fill} rg`,"BT",`${font} ${N(size)} Tf`);
    if(tp){
      const ref=(tp.getAttribute("href")||tp.getAttribute("xlink:href")||"").replace("#",""), d=defs[ref]; if(!d){ops.push("ET","Q");return;}
      const path=flatten(parsePath(d)), str=tp.textContent, total=width(str,size,bold,ls);
      const so=tp.getAttribute("startOffset")||"0", off=so.endsWith("%")?parseFloat(so)/100*path.len:+so;
      const anchor=tp.getAttribute("text-anchor")||s["text-anchor"]||"start";
      let cur=off-(anchor==="middle"?total/2:anchor==="end"?total:0);
      for(const ch of str){ const w=width(ch,size,bold,0), m=path.at(cur+w/2), c=Math.cos(m.ang), sn=Math.sin(m.ang);
        ops.push(`${N(c)} ${N(sn)} ${N(sn)} ${N(-c)} ${N(m.x-w/2*c)} ${N(m.y-w/2*sn)} Tm`,`${pdfStr(ch)} Tj`); cur+=w+ls; }
    } else {
      const str=el.textContent, anchor=s["text-anchor"]||"start", w=width(str,size,bold,ls);
      const x=+el.getAttribute("x")-(anchor==="middle"?w/2:anchor==="end"?w:0), y=+el.getAttribute("y");
      if(ls) ops.push(`${N(ls)} Tc`);
      ops.push(`1 0 0 -1 ${N(x)} ${N(y)} Tm`,`${pdfStr(str)} Tj`);
    }
    ops.push("ET","Q");
  }
  async function addImage(el){
    const href=el.getAttribute("href")||el.getAttribute("xlink:href"); if(!href) return;
    const img=new Image(); img.src=href; await img.decode();
    const iw=img.naturalWidth, ih=img.naturalHeight, cv=document.createElement("canvas"); cv.width=iw; cv.height=ih;
    const c2=cv.getContext("2d"); c2.fillStyle="#fff"; c2.fillRect(0,0,iw,ih); c2.drawImage(img,0,0);
    const px=c2.getImageData(0,0,iw,ih).data, rgb=new Uint8Array(iw*ih*3);
    for(let i=0,j=0;i<px.length;i+=4){rgb[j++]=px[i];rgb[j++]=px[i+1];rgb[j++]=px[i+2];}
    const name="/Im"+(images.length+1); images.push({name,iw,ih,data:await deflate(rgb)});
    const x=+el.getAttribute("x"),y=+el.getAttribute("y"),W=+el.getAttribute("width"),H=+el.getAttribute("height");
    const sc=Math.min(W/iw,H/ih), dw=iw*sc, dh=ih*sc, dx=x+(W-dw)/2, dy=y+(H-dh)/2;   // xMidYMid meet
    ops.push("q",`${N(dw)} 0 0 ${N(-dh)} ${N(dx)} ${N(dy+dh)} cm`,`${name} Do`,"Q");
  }
  async function walk(el,st){
    for(const ch of el.children){
      const tag=ch.tagName; if(tag==="defs"||tag==="title") continue;
      const s={...st}; INH.forEach(a=>{ if(ch.hasAttribute(a)) s[a]=ch.getAttribute(a); });
      if(tag==="text"){ textOps(ch,s); continue; }
      ops.push("q"); const tf=ch.getAttribute("transform"); if(tf) ops.push(tfOps(tf));
      const g=a=>+(ch.getAttribute(a)||0);
      if(tag==="g") await walk(ch,s);
      else if(tag==="image") await addImage(ch);
      else { let geo="", kind="";
        if(tag==="line"){geo=`${N(g("x1"))} ${N(g("y1"))} m\n${N(g("x2"))} ${N(g("y2"))} l`;kind="line";}
        else if(tag==="rect") geo=`${N(g("x"))} ${N(g("y"))} ${N(g("width"))} ${N(g("height"))} re`;
        else if(tag==="path") geo=segOps(parsePath(ch.getAttribute("d")||""));
        else if(tag==="circle"){const cx=g("cx"),cy=g("cy"),r=g("r"); geo=segOps(parsePath(`M${cx-r} ${cy}A${r} ${r} 0 1 1 ${cx+r} ${cy}A${r} ${r} 0 1 1 ${cx-r} ${cy}Z`));}
        if(geo){ const p=paint(s,kind); if(p.op!=="n") ops.push(p.pre+geo+"\n"+p.op); }
      }
      ops.push("Q");
    }
  }
  async function deflate(u8){ const cs=new CompressionStream("deflate"); const w=cs.writable.getWriter(); w.write(u8); w.close(); return new Uint8Array(await new Response(cs.readable).arrayBuffer()); }

  const enc=new TextEncoder(), pages=[];
  for(const svg of (Array.isArray(svgText)?svgText:[svgText])){
    const doc=new DOMParser().parseFromString(svg,"image/svg+xml"), root=doc.documentElement;
    if(root.querySelector("parsererror")) throw new Error("could not read the card drawing");
    const vb=(root.getAttribute("viewBox")||"0 0 612 792").trim().split(/[\s,]+/).map(Number), W=vb[2]||612, H=vb[3]||792;
    defs={}; root.querySelectorAll("[id]").forEach(e=>{ if(e.tagName==="path") defs[e.id]=e.getAttribute("d"); });
    ops=[`1 0 0 -1 0 ${N(H)} cm`]; if(vb[0]||vb[1]) ops.push(`1 0 0 1 ${N(-vb[0])} ${N(-vb[1])} cm`);
    await walk(root,{});
    pages.push({W,H,content:await deflate(enc.encode(ops.join("\n")))});
  }
  const chunks=[], offs=[]; let len=0;
  const push=x=>{const b=typeof x==="string"?enc.encode(x):x; chunks.push(b); len+=b.length;};
  const obj=(n,dict,stream)=>{offs[n]=len; push(`${n} 0 obj\n${dict}\n`); if(stream){push("stream\n");push(stream);push("\nendstream\n");} push("endobj\n");};
  push("%PDF-1.4\n"); push(new Uint8Array([37,226,227,207,211,10]));
  // Objects: 1 catalog, 2 page tree, 3-4 fonts, then a page and its content stream per page, then images, then info.
  const pg=i=>5+2*i, imgFirst=5+2*pages.length, xo=images.map((im,i)=>`${im.name} ${imgFirst+i} 0 R`).join(" ");
  obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
  obj(2,`<< /Type /Pages /Kids [${pages.map((_,i)=>pg(i)+" 0 R").join(" ")}] /Count ${pages.length} >>`);
  obj(3,"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  obj(4,"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  pages.forEach((P,i)=>{
    obj(pg(i),`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${N(P.W)} ${N(P.H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xo?` /XObject << ${xo} >>`:""} >> /Contents ${pg(i)+1} 0 R >>`);
    obj(pg(i)+1,`<< /Length ${P.content.length} /Filter /FlateDecode >>`,P.content); });
  images.forEach((im,i)=>obj(imgFirst+i,`<< /Type /XObject /Subtype /Image /Width ${im.iw} /Height ${im.ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${im.data.length} >>`,im.data));
  const infoN=imgFirst+images.length;
  obj(infoN,`<< /Title ${pdfStr(title||"HPC card")} /Producer ${pdfStr(typeof PAGE_NAME!=="undefined"?PAGE_NAME+" v"+PAGE_VERSION:"HPC Blitz Card Maker")} >>`);
  const xref=len, count=infoN+1;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`+offs.slice(1).map(o=>String(o).padStart(10,"0")+" 00000 n \n").join(""));
  push(`trailer\n<< /Size ${count} /Root 1 0 R /Info ${infoN} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks,{type:"application/pdf"});
}

// ================= VERSION =================
// Bump PAGE_VERSION whenever you change anything that affects a printed card, and add a line to the change log.
// The version and the print date are printed small in the card's bottom-left corner, and stored in PDFs and saved designs.
const PAGE_NAME="HPC Card Maker", PAGE_VERSION="1.65";
// ---- EDIT SWITCH ----
// true:  shows the "Save to extras" button, so series lists, column headings and cut labels can be saved to HPC_Card_Extras.js.
// false: read-only, for posting the page publicly. Extras are still applied to the cards, but nothing on the page can change them.
// v1.56: on the website (http/https) the pages are read-only - editing needs a copy of the files on your own computer.
const ONLINE=/^https?:$/.test(location.protocol);
const EXTRAS_EDITING=!ONLINE;
// Change log:
//   1.0  2026-11-20  First versioned release. Card template and tick formulas (the original scale);
//                    shoulder, black (horseshoe) and red tip stops; Vice A/B; optional wide-cut lines;
//                    "Key Blank" column; printer scale correction; PDF download.
//   1.1  2026-11-20  Added the "HPC scale" beside the original scale:
//                    own rates, zeros and arc-centre positions, separate Vice B depth geometry. The scale in use is printed
//                    on the card's bottom-right corner. Original-scale output is unchanged from 1.0.
//   1.2  2026-11-20  Fix: the Spaces/Depths Units dropdowns now convert the entered values (mm <-> inches) instead of
//                    re-reading the same numbers in the new unit, which moved every tick. Ticks no longer move on a units change.
//   1.3  2026-11-24  HPC scale: tip-stop zeros updated (horseshoe -107.19, red -59.88; were -107.22 / -59.87).
//                    Estimate warnings removed.
//   1.4  2026-11-24  Reference-card list replaced with 12 HPC standard cards (C3, C26, C30, C31, C31X, C34, C35, C37, C45,
//                    C55, CX7, CX32); values entered in inches as printed. C31 has its
//                    .020" widen lines (0.085" side-line distance). Tick formulas unchanged.
//   1.5  2026-11-24  Card-specific adjustments (saved with designs, settable in presets): depth ticks placed for another
//                    jaw, depth/space tick shifts, and a setup note printed under the table. C3 preset now Jaw B with
//                    Jaw A depth positions and a setup note, matching HPC's C3 card.
//   1.6  2026-11-24  C31X preset: widen lines on every space (0.085" side-line distance, as on HPC's C31X), including
//                    cut 1, which is widened by hand with a file because it sits so close to the shoulder.
//   1.7  2026-11-24  Card finder replaces the reference-card dropdown: full-text search of the 12 standard cards plus
//                    the DSD card data (773 non-vehicle records; optional). A DSD card prints its title,
//                    DSD #, Blitz card, gauge ref and punch card in the note area. Tick formulas unchanged.
//   1.8  2026-11-24  Gauge refs 6 and 7 confirmed as the same stops as 8 (red) and 9 (horseshoe); their warning removed.
//   1.9  2026-11-24  The page always opens on the HPC scale; new and unrecognised designs default to it too.
//   1.10 2026-11-24  HPC_Card_Extras.js (optional, beside the page): per-card series list, column headings and cut-label
//                    overrides, applied when a card is loaded and included in the search. "Save to extras" writes the
//                    file; set EXTRAS_EDITING=false near the top of the script to post the page read-only.
//   1.11 2026-11-24  "DEPTHS" printed just under the top of the depths arc and "SPACES" just under the top of the spaces arc.
//   1.12 2026-11-24  New bottom row across the table: cut-to-cut spacing and depth increment, worked out from the cut values
//                    ("varies" with the range when the steps are uneven). The setup note moved down one row to make room.
//   1.13 2026-11-24  Spaces and Depths tables: Inch column now comes before the mm column.
//   1.14 2026-11-24  "Vice" renamed "Jaw" on the card and the form. The vice picture is replaced by a bold panel: large
//                    "JAW A/B" and a stop block (shoulder = black outline, horseshoe tip = solid black, red tip = solid
//                    red). Cut-to-cut row now drawn as separate text pieces so its bold labels and gap survive in the PDF.
//   1.15 2026-11-24  "Jaw: A" heading and the "Align ..." line dropped (the jaw/stop panel shows both). The cutter moved
//                    under the panel, and the card title now spans the top row over the middle and right columns.
//   1.16 2026-11-24  Card title gets the whole top row; "Spaces"/"Depths" moved down to a new heading row. Cut-to-cut and
//                    depth increment moved from the bottom row into the middle cell under the cutter. "JAW A/B" smaller.
//   1.17 2026-11-24  Card title centred. Key Blank column widened (Series/Key Blank divider moved left 7 pt) so its heading fits.
//   1.18 2026-11-25  A card picked in the finder puts its title in the top row of the table, followed by its HPC # when it
//                    has one ("Schlage Large Pin · HPC #: C45"). The title is no longer the first note line on DSD cards.
//   1.19 2026-11-26  Lighter jaw/stop panel: "JAW A/B" at 13 pt, and the stop in a slim rounded tag on one line (shoulder =
//                    thin outline, horseshoe and red tip = solid black with white lettering). No colour, so the card prints
//                    the same in black and white and doesn't rely on red/black for colour-blind readers.
//   1.20 2026-11-26  Card number ("HPC #: C45", or "DSD #: 1204" for cards with no HPC #) moved out of the title row into
//                    the jaw/stop panel, on its own line above "JAW A/B" and in the same font, so the title row holds only
//                    the title. New "Card number" field; older designs have the number split out of their title on load.
//   1.21 2026-11-26  "DSD# nnn" printed before the scale name in the bottom-right corner when the card has a DSD number
//                    (new "DSD #" field, filled in for the standard cards and DSD records).
//   1.22 2026-12-03  The card notes box (lines printed above the depths arc) moved out of "Card-specific adjustments" into
//                    the main form under the series list, so a loaded card's notes can be seen and edited before printing.
//   1.23 2026-12-03  Save to extras also keeps the card notes ("note": [line, ...] in HPC_Card_Extras.js; [] = no notes).
//   1.24 2026-12-03  Bottom-edge text (version/date at left, DSD# and scale at right) centred between the card's side edge
//                    and the edge of the notch cutout, away from the corners, so it survives the corners being snipped.
//   1.25 2026-12-03  A depth or space tick shift is now printed on the card: a boxed "NON-STANDARD TICK MARKS" warning
//                    inside the spaces arc, just above the notch, giving each shift in inches and mm.
//   1.26 2026-12-04  Spaces/Depths tables print their decimal points: inches as .335 / 1.011, mm as 8.51 / 25.68. All the
//                    numbers in both tables share one size, 5.89 pt unless the widest one needs less to stay inside its cell.
//   1.27 2026-12-04  "Print large title" option (off by default; once turned on it stays on in this browser until turned
//                    off): the card is 1/4" taller at the top only and the title row gains that 1/4", with the title in a
//                    larger font. Arcs, table body, notch and bottom edge don't move.
//   1.28 2026-12-04  "Copy extras line" button: copies this card's HPC_Card_Extras.js line to the clipboard and shows it
//                    in a box on the page, for browsers that can't write the file (paste it into the file by hand).
//   1.29 2026-12-04  Card drawing moved into HPC_Card_Render.js, shared with the new print-list page
//                    (HPC_Blitz_Card_Print.html), so both draw identical cards. PDF writer can make several pages, each
//                    sized from its SVG. No change to any printed card.
//   1.30 2026-12-04  Save to extras / Copy extras line also keep an edited card title ("title" in HPC_Card_Extras.js),
//                    and the finder searches saved titles.
//   1.31 2026-12-04  Vehicle cards (automotive, motorcycle, marine, truck/RV) are back in HPC_Card_Data.js, tagged "cat".
//                    The finder shows Locks, Vehicles or All (default Locks, remembered). A card's finder category can be
//                    changed and saved to extras ("cat"). No change to any printed card.
//   1.32 2026-12-04  Pages warn when HPC_Card_Data.js or HPC_Card_Extras.js is in the folder but can't be read (a typo
//                    such as a stray comma), and Save to extras refuses to overwrite an unreadable extras file.
//   1.33 2026-12-04  Browser-only extras changes that HPC_Card_Extras.js already holds are dropped on load, so a stale
//                    browser copy can no longer hide what's in the file; any that remain are named on the pages and can
//                    be discarded (discardPending).
//   1.34 2026-12-07  Large title: the title sits at the top of its taller row (readable with the card in the machine),
//                    not centred. Jaw B depth scale drawn on the Jaw A arc: arc, end dots and tick lengths as Jaw A, each
//                    tick moved along its own pointer line (the ray from the Jaw A arc centre, the machine's pivot) so
//                    every cut reads exactly as before. Original scale (one arc for both jaws) unchanged.
//   1.35 2026-12-07  Large title adds 1/2" (was 1/4"), all of it to the title row; the rest of the card is unchanged.
//                    On a portrait sheet the whole drawing (card and rulers) moves 1/4" down the page so the card's top
//                    edge stays 1/3" from the paper's edge, where printers can reach.
//   1.36 2026-12-07  Portrait sheets: the card is centred top to bottom on the page (with the scale-check rulers under it,
//                    card and rulers are centred together); the 9" vertical ruler is centred on the page on its own.
//                    Only the card's place on the sheet changes; the card itself does not.
//   1.37 2026-12-07  The 12 standard HPC cards are no longer a separate built-in set: they are found and drawn from their
//                    DSD records (HPC_Card_Data.js) as listed there; their series lists moved to HPC_Card_Extras.js. Old
//                    "card:C45"-style keys in designs, print lists and extras are read as the matching "dsd:" key.
//   1.38 2026-12-07  Widen (wide-cut) lines can be saved to extras: "wide":"0.085" = on, with that side-line distance
//                    in inches; "wide":false = off.
//   1.39 2026-12-07  Large title only: everything in the chart below the title row moves up one chart row (8.275 pt) so
//                    the bottom row shows in the machine's window; the title row loses that height, its top stays put.
//                    Cards without the large title are unchanged.
//   1.40 2026-12-07  Large title: the title row's top (and the card's top edge with it) comes down 1/8"; the card is now
//                    3/8" taller than a standard card. The rest of the chart and the card stay where they were.
//   1.41 2026-12-07  Card Maker: "Copy as custom card" makes the card's dsd_custom.json record (plus an extras line for its
//                    series, notes and widen lines) to paste in before running dsd_build.py. No change to printed cards.
//   1.42 2026-12-08  Card Maker: the orange end-of-arc warning now appears only when a tick runs into, or comes within 1 pt
//                    of, the dot at the end of its arc (was: any tick within 4° / 3° of the end). No change to printed cards.
//   1.43 2026-12-08  More card data loaded beside the DSD cards (numbered 10000+). No change to existing cards.
//   1.44 2026-12-09  More card data loaded (numbered 30000+). No change to existing cards.
//   1.45 2026-12-09  Card database: every card now comes from Blitz_Card_Database.js (one record per card, merged from all
//                    sources) instead of the three source files. Cards print "Card #N" (the permanent card number) and the first
//                    DSD # bottom right; the panel shows the HPC # when there is one. Key blanks go in the Key Blank column, the
//                    card's notes print. New key stop "tip stop - which?" for cards that need a tip stop not yet known. Card keys
//                    are "id:N"; old keys (dsd:N, card:C45) are translated by Blitz_Card_KeyMap.js.
//   1.46 2026-12-09  Retired cards (status "retired" in the database) no longer show in the finder, the card counts or
//                    ◀ ▶ browsing. Saved print lists and designs that name one still draw it. No change to printed cards.
//   1.47 2026-12-09  Widen (wide-cut) lines come from the card database ("wide": side-line distance from the cut centre in
//                    inches, blank = none), set in the Card Editor; an extras "wide" still overrides it. C31 / C31X's 0.085"
//                    moved from the extras file into the database, so those cards print exactly as before.
//   1.48 2026-12-09  Widen lines point at the spaces-arc centre like the ticks (were drawn parallel to the tick, which looked
//                    angled in against the curved arc). The side-line distance is now measured halfway up the lines (C31's
//                    0.085": .0827" at the arc, .0873" at the top). Changes cards with widen lines only.
//   1.49 2026-12-09  Alternative depth labels: a depth may carry a third value, [label, inches, alt], printed small just
//                    above the arc on the clockwise side of its tick, as on HPC's C55 (Yale original depths 0-4 for 1-5).
//                    Cards without one are unchanged.
//   1.50 2026-12-10  Key blanks are split into Key Blank rows at semicolons only, so a blank's text may contain commas.
//                    (The database's comma separators were changed to semicolons at the same time: no card changes.)
//   1.51 2026-12-10  Series column from the card database ("series": rows separated by semicolons), printed row by row
//                    beside the key blanks. An empty entry ("A; ; C") leaves that row's cell empty. Extras series still replace both.
//   1.52 2026-12-10  Alternative space labels: a space may carry a third value too ([label, inches, alt]), printed small at
//                    the base of its tick on the side toward the next space (counter-clockwise), as depths do toward the next depth.
//   1.53 2026-12-11  Bottom corners rounded like HPC's own cards (12 pt radius); the bottom-edge text keeps clear of them.
//                    Depth and space tick numbers moved in to half their old gap from the tick ends (2.6 pt), each number placed
//                    by its own size and angle so the gap is the same all round the arc; easier to read in the machine.
//   1.54 2026-12-14  One scale only: the original scale is gone, every card uses the HPC scale, and "HPC scale" is no longer
//                    printed in the bottom-right corner (it shows the card # and DSD # only). Tick positions unchanged.
//   1.55 2026-12-14  Values can be edited in millimetres (Card Maker and Database Editor, one remembered choice). The printed
//                    card doesn't depend on that choice: cut-to-cut and depth increment are worked out the same way for
//                    both (mm first only when the step is a clean metric figure). Inch cards print exactly as before.
//   1.56 2026-12-16  Online (opened from the website) the pages are read-only: no Save to extras, and the Database Editor
//                    can't save. Opened from a copy of the files on your computer, everything works as before. Cards unchanged.
//   1.57 2026-12-16  Scale-check rulers print in the units chosen for editing: one horizontal and one vertical ruler, inches
//                    (7 in, 9 in) or millimetres (170 mm, 220 mm), instead of inch and mm horizontal rulers. Cards unchanged.
//   1.58 2026-12-18  stateToRecord: a Card Maker card or design -> database fields (Card Maker "Add to database", Database
//                    Editor "Import design"). Cards unchanged.
//   1.59 2026-12-18  Card layouts: Regular, Large title and the new HPC style, chosen from a list (CARD_LAYOUTS - more can
//                    be added). HPC style: title and HPC number in boxes down the card's right edge (readable with the cards
//                    filed in a folder), a LOCATION write-in box, a narrower centre box (stop name on two lines when needed)
//                    and partial arcs (each arc drawn from a little before its first tick to a little past its last). Ticks,
//                    numbers and the card outline don't move. All layouts: Series / Key Blank text too long for its cell now
//                    shrinks a little and then wraps onto two lines in the cell instead of running into the next one.
//   1.60 2026-12-18  An arc is drawn longer than the template only when a card has a tick past its end that is still on
//                    the card: it then runs just past that tick (end dot moved with it), never off the card, into the notch,
//                    over the bottom text or (HPC style) into the LOCATION box. Ticks off the card are left as they were (bad data). All other
//                    cards are unchanged.
//   1.61 2026-12-19  CUTTER_DIAMETERS: a table of cutting-wheel diameters, kept for future use. Nothing reads it yet, so
//                    no change to printed cards.
//   1.62 2026-12-19  Scale-check rulers: 6 in (150 mm) along the paper's short side, 9 in (225 mm) along its long side, the
//                    same on every page and in either orientation (were 7 in / 9 in, 170 / 220 mm here). Cards unchanged.
//   1.63 2026-12-19  HPC style: DEPTHS / SPACES on a partial arc are kept at least 3.5 pt inside the arc line (whole name,
//                    not just its middle; it could touch the arc on small arcs off to one side, e.g. C29, C34) and clear of
//                    the notch. Regular and Large title cards unchanged.
//   1.64 2026-12-19  Blitz_Card_KeyMap.js removed: every saved list and the extras file use card-number keys ("id:N"), so
//                    keys from before the card database are no longer translated. Cards unchanged.
//   1.65 2026-12-19  HPC style: the chart's Depths table is on the left and Spaces on the right, as on HPC's cards. Regular
//                    and Large title cards unchanged.
const today=()=>new Date().toLocaleDateString("en-CA");   // local date as YYYY-MM-DD
const versionText=()=>`${PAGE_NAME} v${PAGE_VERSION} · ${today()}`;
// Bottom-edge text, each piece centred on the flat strip between the card's side edge and the notch cutout (measured
// at the text's baseline, where the notch edge slopes inward), so trimming the bottom corners never reaches it.
function versionSVG(){
  const y=422, c=G.card, [lbx,,ltx,lty]=G.notch.l, [rbx,,rtx,rty]=G.notch.r;
  const lx=lbx+(ltx-lbx)*(c.y1-y)/(c.y1-lty), rx=rbx-(rbx-rtx)*(c.y1-y)/(c.y1-rty);   // notch edges at the baseline
  const R=G.cornerR||0, dy=y-(c.y1-R), inset=dy>0?R-Math.sqrt(Math.max(0,R*R-dy*dy)):0;   // the rounded corner's edge at the baseline
  const piece=(s,a,b)=>{ const sz=Math.min(5,(b-a-6)/(textW(s,1,0)||1));   // 5 pt, shrunk only if it won't fit with 3 pt each side
    return `<text x="${f((a+b)/2)}" y="${y}" font-size="${f(sz)}" text-anchor="middle">${esc(s)}</text>`; };
  const dsd1=String(S.dsd||"").split(",")[0].trim(), more=String(S.dsd||"").includes(",")?"+":"";
  const right=[String(S.cardId||"").trim()?"Card #"+String(S.cardId).trim():"",dsd1?"DSD# "+dsd1+more:""].filter(Boolean).join(" · ");   // (no scale name since v1.54)
  return `<g font-family="Arial, Helvetica, sans-serif" fill="#000">`+piece(versionText(),c.x0+inset,lx)+piece(right,rx,c.x1-inset)+`</g>`;
}
// The 12 HPC standard cards were built-in cards until v1.37. They are DSD records, so they
// are now found and drawn from HPC_Card_Data.js like every other card; their series lists moved to HPC_Card_Extras.js.
// Their old keys ("card:C45") still work in saved designs, print lists and extras: they are read as the DSD record's key.
// Card keys are "id:N" (the card database's permanent card number). Keys from before the database ("dsd:40", "card:C45")
// were translated by Blitz_Card_KeyMap.js until v1.64; that file is gone, so such keys no longer find a card (a design
// holding one still opens, as a fixed copy). cardKey stays as the one place keys are read.
const cardKey=k=>String(k||"");


// ---------- Template geometry (PDF points, 1/72 in, page origin top-left) ----------
const G = {
  card:{x0:42.48,y0:41.955,x1:341.4,y1:426.6},
  outline:"M42.48 41.955H341.4V414.6A12 12 0 0 1 329.4 426.6H240.81L204.81 361.125C201.6 357.307 196.867 355.103 191.872 355.103C186.915 355.103 182.205 357.277 178.995 361.057L143.062 426.6H54.48A12 12 0 0 1 42.48 414.6Z",
  cornerR:12,   // bottom corners rounded like HPC's cards (radius 12 pt, about 1/6")
  notch:{l:[143.062,426.6,178.995,361.057], r:[240.81,426.6,204.81,361.125]},   // notch edges: [bottom x, bottom y, top x, top y]
  depthArc:{cx:191.864,cy:414.394,r:183.66, a0:-43.89, a1:41.62, p0:[64.545,282.037], p1:[313.86,277.11]},
  spaceArc:{cx:191.872,cy:372.468,r:99.12, a0:-105.95, a1:105.35, p0:[96.562,399.705], p1:[287.46,398.7]},
  dots:[[313.87,276.98],[64.45,281.99],[287.55,398.69],[96.44,399.68]], dotR:2.764,
  depthTick:{r0:183.66,r1:195.02,label:201.17},   // label: centre radius of an upright number at the top of the arc (v1.53; was 203.77)
  spaceTick:{r0:99.12,r1:110.48,side:104.78,off:0.76,label:116.63},   // (v1.53; was 119.15)
  labelGap:2.6,   // clear space between a tick's end and its number (v1.53; half the old 5.2 pt)
  labelSize:9.92, stroke:0.375,
  depthAlt:{size:6.5, up:3.6, gap:1.2},   // alternative label (depths v1.49, spaces v1.52): font size, centre this far up the tick from the arc, gap from the tick
  arcName:{size:7, dy:10}   // "DEPTHS" / "SPACES": font size and baseline distance below the top of each arc
};
// ================= SCALE =================
// Rates are degrees per mm; zeros are degrees clockwise from 12 o'clock. dAx/dAy, dBx/dBy (depth arc, Jaw A / Jaw B)
// and sx/sy (spaces arc) move that arc's centre away from the card template's position, in points (+x right, +y down).
// ST / SR are the black (horseshoe) and red tip-stop zeros.
const SCALES={
  hpc:{label:"HPC scale", tipEstimated:false,
    cal:{Ds:11.5516,DsB:11.6983,DA:68.947,DB:58.241,Ss:6.7723,SS:101.939,ST:-107.19,SR:-59.88,dAx:0.24,dAy:-0.86,dBx:-0.77,dBy:-4.32,sx:0.15,sy:-2.69,DT:0,ST2:0}},
};
const CAL_DEFAULT=SCALES.hpc.cal;
// ---------- Cutting-wheel diameters (v1.61, for future use: nothing reads this table yet) ----------
// The depth scale above is built for one cutter diameter, CUTTER_REF_DIA. A wheel of another diameter cuts deeper or
// shallower at the same setting by half the difference, so a later version may move depth ticks by
// (diameter - CUTTER_REF_DIA) / 2 mm for such cutters (see the Help, "Cutter diameters"). Diameters in mm; null = not
// known yet; CUTTER_REF_DIA = standard size. Add or correct entries as diameters are confirmed; keep the note saying where each figure came from.
const CUTTER_REF_DIA=60.325;   // mm (2-3/8"): the diameter the depth scale is built for
const CUTTER_DIAMETERS={
  "CW-1011":   {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-1011CC": {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-14MC":   {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-14MCC":  {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-1012":   {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-1013":   {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-1014":   {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-20FM":   {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-32MC":   {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-90MC":   {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-105":    {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-128C":   {dia:null,            note:""},
  "CW-45SMS":  {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-47MC":   {dia:60.83,           note:"Non-standard diameter (2026-12-19). Cards using it are retired until checked against original HPC cards."},
  "CW-47MCC":  {dia:60.83,           note:"Carbide version of the CW-47MC, same diameter (2026-12-19). Non-standard."},
  "CW-BC":     {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-CC":     {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-DC":     {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-EC":     {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
  "CW-FC":     {dia:CUTTER_REF_DIA,  note:"Standard size (confirmed 2026-12-19)."},
};
// A cutter's table entry from a card's cutter text: case and spaces ignored, extras after the model ("CW-EC+5/8") dropped.
function cutterInfo(name){ const k=String(name||"").toUpperCase().replace(/\s+/g,"");
  if(CUTTER_DIAMETERS[k]) return {model:k,...CUTTER_DIAMETERS[k]};
  const m=Object.keys(CUTTER_DIAMETERS).sort((a,b)=>b.length-a.length).find(c=>k.startsWith(c));
  return m?{model:m,...CUTTER_DIAMETERS[m]}:null; }
function freshCals(){ const o={}; for(const k in SCALES) o[k]={...SCALES[k].cal}; return o; }
// Earlier built-in values that have since been replaced. A remembered or saved calibration still holding one of these
// was never edited by hand, so it is brought up to the current value; numbers changed by hand are left alone.
const OLD_DEFAULTS={hpc:{ST:[-107.22],SR:[-59.87]}};   // earlier HPC tip-stop values
function upgradeCals(cals){ for(const sc in OLD_DEFAULTS) for(const k in OLD_DEFAULTS[sc]){ const c=cals[sc];
  if(c && OLD_DEFAULTS[sc][k].some(v=>Math.abs(+c[k]-v)<1e-9)) c[k]=SCALES[sc].cal[k]; } return cals; }
function cal(){ return S.cals.hpc; }
// The jaw whose depth scale places the depth ticks: normally the card's Vice, unless a card-specific adjustment overrides it
// (e.g. HPC C3: clamp in Jaw B, depth ticks at the Jaw A positions).
function depthVice(){ return S.tickVice==="A"||S.tickVice==="B" ? S.tickVice : S.vice; }
function shiftMM(kind){ const v=parseFloat(kind==="spaces"?S.spaceShift:S.depthShift); return isFinite(v)?v*25.4:0; }
// The arcs (and their end dots) moved to where the scale puts each centre; the depth arc depends on the vice.
// The depth arc is always drawn where Jaw A puts it (v1.34): A cards line up best with the machine's windows. Jaw B
// ticks are placed on it by drawnDepthAngle below.
function arcs(){
  const c=cal(), dx=+c.dAx||0, dy=+c.dAy||0, sx=+c.sx||0, sy=+c.sy||0;
  const mv=(a,x,y)=>({...a,cx:a.cx+x,cy:a.cy+y,p0:[a.p0[0]+x,a.p0[1]+y],p1:[a.p1[0]+x,a.p1[1]+y]});
  return {D:mv(G.depthArc,dx,dy), I:mv(G.spaceArc,sx,sy),
    dots:G.dots.map(([x,y],i)=>i<2?[x+dx,y+dy]:[x+sx,y+sy])};
}


// ---------- State ----------
let S;
function blankState(){
  return {idText:"", cardNo:"HPC #: ", dsd:"", cutter:"CW-1011", vice:"A", stop:"shoulder", imgMode:"auto", customImg:null,
    align:"Align Shoulder", colA:"Series", colB:"Key Blank", series:"",
    spaceUnit:"in", depthUnit:"in", spaces:[["1",""]], depths:[["0",""]], scale:"hpc", cals:freshCals(), ruler:true,
    wideLines:false, wideOff:"0.0105",
    // Card-specific adjustments (blank = normal card). Add new per-card exceptions here and in FIELDS,
    // so they are saved with designs and loaded from presets in one place.
    tickVice:"", depthShift:"", spaceShift:"", note:"",
    cat:"",          // finder category of a card loaded by the finder: lock, auto, moto, marine, truck (not printed)
    cardId:"",      // the card database's permanent card number (printed bottom right); blank for cards not from the database
    source:null,    // set when loaded from the card database: {id, dsd, blitz, title, status, flags}
    extrasKey:"",   // the card's key in HPC_Card_Extras.js ("id:34"); blank for designs not loaded by the finder
    base:null};     // the card as it came from the data, before extras: what "Save to extras" compares against
}
// Merge a saved/loaded design onto defaults; "Alba" on the source cards should read "Key Blank".
function fixState(s){
  if(s&&s.cardNo==null) Object.assign(s,splitCardNo(s.idText));   // designs before v1.20 kept the number in the title
  if(s&&s.dsd==null) s.dsd=String((s.source&&s.source.dsd)||((s.cardNo||"").match(/DSD #:\s*(\S+)/)||[])[1]||"");   // before v1.21
  s=Object.assign(blankState(),s);
  s.extrasKey=cardKey(s.extrasKey||"");   // keys from before the card database (v1.45) are translated
  delete s.cal; s.scale="hpc";   // one scale only (v1.54): designs saved on the old original scale open on the HPC scale
  const base=freshCals(), given=s.cals||{}; s.cals={};
  for(const k in base) s.cals[k]=Object.assign(base[k], given[k]||{});
  upgradeCals(s.cals);
  if(/^\s*alba\s*$/i.test(s.colB)) s.colB="Key Blank";
  return s;
}
// Split "Title · HPC #: C45" (or just "HPC #: C45") into the title and the card number (v1.20 keeps them apart).
function splitCardNo(t){
  t=String(t||""); const m=t.match(/(?:HPC|DSD) #:\s*\S*/);
  return m?{idText:t.replace(m[0],"").replace(/\s*·\s*$|^\s*·\s*/g,"").trim(),cardNo:m[0].trim()}:{idText:t.trim(),cardNo:""};
}

// ---------- Maths ----------
function parseVal(str,unit){
  str=String(str??"").trim(); if(!str) return null;
  let v=Number(str); if(!isFinite(v)) return NaN;
  if(!str.includes(".")){ if(unit==="in" && Math.abs(v)>=10) v/=1000; else if(unit==="mm" && Math.abs(v)>=100) v/=100; }
  // mm values are put on a ten-millionth-of-an-inch grid (v1.55), so a cut typed in mm draws and prints exactly like the
  // same cut typed in inches (no float drift); the change is under 0.000003 mm
  return unit==="in" ? v*25.4 : Math.round(v/25.4*1e7)/1e7*25.4;   // -> mm
}
function depthAngle(mm){const c=cal(), b=depthVice()==="B"; return (b?+c.DB:+c.DA) - (b?+c.DsB:+c.Ds)*mm + (+c.DT);}
// Jaw B depth ticks on the Jaw A arc. depthAngle gives a Jaw B tick's angle about the Jaw B arc centre
// (dBx/dBy), whose arc sits a little higher than Jaw A's. The machine's pointer turns about one pivot, the Jaw A arc
// centre, so a tick reads correctly wherever it sits on the pointer line through that pivot. Each B tick is moved along
// its pointer line, from the B arc onto the A arc: the angle returned is the one about the A centre. Every reading stays
// exactly as it was; only the arc's place on the card changes.
function drawnDepthAngle(ang){
  if(depthVice()!=="B") return ang;
  const c=cal(), r=G.depthArc.r, ax=G.depthArc.cx+(+c.dAx||0), ay=G.depthArc.cy+(+c.dAy||0), bx=G.depthArc.cx+(+c.dBx||0), by=G.depthArc.cy+(+c.dBy||0);
  if(ax===bx&&ay===by) return ang;
  const qx=bx+r*Math.sin(rad(ang)), qy=by-r*Math.cos(rad(ang));   // where the tick met the B arc
  return Math.atan2(qx-ax, ay-qy)*180/Math.PI; }
// Tip stops measure from the key tip, so their scale runs the opposite way round the arc to shoulder stops.
function spaceAngle(mm){const c=cal();
  if(S.stop==="tip"||S.stop==="tipq") return (+c.ST)+(+c.Ss)*mm+(+c.ST2);   // tipq = tip stop needed, which one not known
  if(S.stop==="red") return (+c.SR)+(+c.Ss)*mm+(+c.ST2);
  return (+c.SS)-(+c.Ss)*mm+(+c.ST2);}
const rad=d=>d*Math.PI/180;
function polar(arc,r,deg){return [arc.cx+r*Math.sin(rad(deg)), arc.cy-r*Math.cos(rad(deg))];}
const END_GAP_MIN=1;   // pt (about 1/72"): less clear paper than this between a tick and an end dot gets a warning
function endDotGap(kind,ang){
  const A=arcs(), arc=kind==="spaces"?A.I:A.D, T=kind==="spaces"?G.spaceTick:G.depthTick, ds=kind==="spaces"?A.dots.slice(2):A.dots.slice(0,2);
  const a=polar(arc,T.r0,ang), b=polar(arc,T.r1,ang), vx=b[0]-a[0], vy=b[1]-a[1];
  return Math.min(...ds.map(([x,y])=>{ const t=Math.max(0,Math.min(1,((x-a[0])*vx+(y-a[1])*vy)/(vx*vx+vy*vy)));
    return Math.hypot(x-(a[0]+t*vx),y-(a[1]+t*vy)); }))-G.dotR-G.stroke/2;
}
function cuts(kind){
  const unit=kind==="spaces"?S.spaceUnit:S.depthUnit, arc=kind==="spaces"?arcs().I:arcs().D;
  const list=S[kind].map(([lab,val],i)=>{
    const alt=String((S[kind][i]||[])[2]??"").trim();   // alternative label (depths v1.49, spaces v1.52)
    const mm=parseVal(val,unit); if(mm===null||isNaN(mm)) return {i,lab,mm,alt,bad:mm===null?"empty":"not a number"};
    const ang=kind==="spaces"?spaceAngle(mm+shiftMM(kind)):drawnDepthAngle(depthAngle(mm+shiftMM(kind)));
    // gap = clear paper (pt) between the drawn tick and the nearer end dot of its arc; below END_GAP_MIN the tick
    // runs into (or nearly into) the dot and is hard to read. (Before v1.42 this was "within 4°/3° of the arc end",
    // which flagged cards that print fine; a tick's number sits 12.8 pt or more outside the dot, so it never clashes.)
    const gap=endDotGap(kind,ang);
    const bad = ang<arc.a0||ang>arc.a1 ? "off the arc" : (gap<END_GAP_MIN ? "near arc end" : "");
    return {i,lab,mm,inch:mm/25.4,ang,bad,gap,alt};
  });
  // v1.60: a tick past the template's arc end that the lengthened arc reaches is fine (ext: true); and ticks near an end
  // that was lengthened no longer sit by its dot.
  const full=kind==="spaces"?G.spaceArc:G.depthArc, [e0,e1]=arcSpan(arc,list,full);
  if(e0!==full.a0||e1!==full.a1) list.forEach(c=>{ if(c.ang==null) return;
    if(c.bad==="off the arc"&&c.ang>=e0&&c.ang<=e1){ c.bad=""; c.ext=true; }
    else if(c.bad==="near arc end"&&((e1!==full.a1&&c.ang>0)||(e0!==full.a0&&c.ang<0))) c.bad=""; });
  return list;
}

// ---------- SVG ----------
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c]));
const f=n=>(+n).toFixed(3);
const FONT='font-family="Arial, Helvetica, sans-serif"';
function line(x1,y1,x2,y2){return `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`;}
function txt(x,y,s,size,opts={}){return `<text x="${f(x)}" y="${f(y)}" font-size="${size}"${opts.bold?' font-weight="bold"':''}${opts.anchor?` text-anchor="${opts.anchor}"`:''}>${esc(s)}</text>`;}

// Cut-to-cut spacing / depth increment, per cut number, from the cuts with whole-number labels in table order
// (extra cuts such as C31X "R", CX7 "5½" or CX32 "W" and "4/8" are skipped; all cuts are used if fewer than two qualify).
// Steps within 1 thou (0.01 mm) of each other count as the same, so table rounding like .012/.013 still agrees.
// The step most cuts follow wins if more than half do, so an odd cut doesn't hide it (Schlage-style "0" = deepest cut,
// a skipped number). Returns {mm}, or {lo,hi} (mm) when no step has a majority, or null with fewer than two values.
function cutStep(list,unit){
  const ok=list.filter(c=>c.mm!=null&&!isNaN(c.mm));
  let use=ok.filter(c=>/^\d+$/.test(String(c.lab).trim()));
  const byNum=use.length>=2; if(!byNum) use=ok; if(use.length<2) return null;
  // steps under 0.1 mm are paired positions (Emhart High Security lists .250/.251), not a real step
  const d=use.slice(1).map((c,i)=>{ const n=byNum?Math.abs(+c.lab-(+use[i].lab))||1:1; return Math.abs(c.mm-use[i].mm)/n; }).filter(x=>x>=0.1);
  if(!d.length) return null;
  const tol=unit==="in"?0.0011*25.4:0.011;
  let best=[]; d.forEach(s=>{ const g=d.filter(x=>Math.abs(x-s)<=tol); if(g.length>best.length) best=g; });
  if(best.length*2<=d.length && d.length>1) return {lo:Math.min(...d),hi:Math.max(...d)};
  return {mm:best.reduce((a,b)=>a+b,0)/best.length};
}
// Inches as on the cards (.150). Snaps to the nearest whole thou, half thou or 64th within 0.1 thou (.01256 -> .0125).
function inchText(mm){
  const t=mm/25.4*1000, c=[Math.round(t),Math.round(t*2)/2,Math.round(t*64/1000)*1000/64].sort((x,y)=>Math.abs(x-t)-Math.abs(y-t))[0];
  const v=Math.abs(c-t)<=0.1?c/1000:mm/25.4;
  let s=v.toFixed(4); if(/0$/.test(s)) s=s.slice(0,-1);
  return s.replace(/^0\./,".");
}
function stepText(st,unit){
  if(!st) return "—";
  const inch=inchText, mmT=mm=>(Math.round(mm*100+1e-9)/100).toFixed(2);
  // Millimetres first on metric cards, and on inch cards whose step is a clean metric figure but not a clean inch one
  // (e.g. 3.80 mm reads better than .1496").
  const t64=mm=>{ const t=mm/25.4*64; return Math.abs(t-Math.round(t))*1000/64<=0.1; };   // a 64th of an inch (.0156", .1406")
  const metric=mm=>unit==="mm" || (/\.\d{4}$/.test(inch(mm)) && !t64(mm) && Math.abs(mm*20-Math.round(mm*20))<=0.08);
  const one=mm=>metric(mm) ? `${mmT(mm)} mm (${inch(mm)}")` : `${inch(mm)}" (${mmT(mm)} mm)`;
  if(st.mm!=null) return one(st.mm);
  return unit==="mm" ? `varies ${mmT(st.lo)}–${mmT(st.hi)} mm` : `varies ${inch(st.lo)}–${inch(st.hi)}"`;
}
// Table layout (v1.16): row 1 = card title across the full width; row 2 = "Spaces" / "Depths" headings; row 3 = Inch/mm
// headings; then the 12 cut rows. Series/Key Blank headings span rows 2-3. The middle column is one cell from under the
// title to the bottom: jaw/stop panel, cutter, cut-to-cut and depth increment.
const TABLE_DROP=10.5;   // everything under the title row sits this much lower than on the HPC template (the new heading row)
// Chart geometry for the current layout: the centre box's right edge (cR), the Series/Key Blank divider (kb), the chart's
// right edge (XR), the centre box's width and centre, and the title's centre. HPC style takes 25 pt out of the centre box
// for the edge band; the Series and Key Blank columns keep their widths.
function chartGeom(){ const e=!!cardLayoutDef().edge, cR=e?214.48:239.4, XR=e?310.73:335.73;
  return {cR, XR, kb:cR+55.1, W:cR-144.48, cx:e?(144.48+cR)/2:191.94, tx:e?(48.12+XR)/2:191.94, tw:XR-52.73}; }
// A Series / Key Blank cell (v1.59): normal size if it fits, else shrunk down to 4.6 pt, else two lines (split at the best
// space or comma) as large as fit, so text never runs into the next cell.
function cellText(x,w,rowTop,t){ if(!t) return ""; w-=2.9; const s1=Math.min(5.89,w/(textW(t,1,0)||1));
  if(s1>=4.6) return txt(x,rowTop+5.46,t,s1>=5.89?5.89:f(s1));
  const parts=t.split(/(?<=[\s,;])/); let best=null;
  for(let i=1;i<parts.length;i++){ const a=parts.slice(0,i).join("").trim(), b=parts.slice(i).join("").trim(), m=Math.max(textW(a,1,0),textW(b,1,0)); if(a&&b&&(!best||m<best.m)) best={a,b,m}; }
  if(!best) return txt(x,rowTop+5.46,t,f(s1));
  const s=Math.min(4.1,w/best.m); return txt(x,rowTop+3.75,best.a,f(s))+txt(x,rowTop+7.6,best.b,f(s)); }
function tableSVG(sp,dp){
  const o=[], D=TABLE_DROP, R2=58.988, R3=R2+D, R4=67.5+D, BOT=166.8+D, {cR,XR,kb,W,cx,tx,tw}=chartGeom();
  const E=titleExtra(), TT=47.64-E;   // table top: only the title row grows (upward) for a large title
  // Large title (v1.39): the rest of the chart moves up one chart row (U) inside group T; the title row is U shorter.
  const U=E?(166.8-67.5)/12:0, T=U?`<g transform="translate(0 ${f(-U)})">`:"", SG=`<g stroke="#000" stroke-width="${G.stroke}" fill="none">`;
  o.push(`<rect x="48.12" y="${f(TT)}" width="${+(XR-48.09).toFixed(3)}" height="${f(11.35+E-U)}" fill="#e0e0e0"/>`); if(U) o.push(T);
  o.push(
         `<rect x="48.12" y="${f(R2)}" width="96.36" height="${f(R4-R2)}" fill="#e0e0e0"/><rect x="${cR}" y="${f(R2)}" width="${+(XR-cR+0.03).toFixed(3)}" height="${f(R4-R2)}" fill="#e0e0e0"/>`,
         `<rect x="48.12" y="${f(R4)}" width="14.16" height="${f(BOT-R4)}" fill="#e0e0e0"/><rect x="96.36" y="${f(R4)}" width="14.16" height="${f(BOT-R4)}" fill="#e0e0e0"/>`);
  const rows=[67.5,75.795,84.052,92.34,100.628,108.893,117.18,125.467,133.732,142.02,150.307,158.572,166.8].map(y=>y+D);
  o.push(`<g stroke="#000" stroke-width="${G.stroke}" fill="none">`);
  const frame=`<rect x="48.24" y="${f(TT)}" width="${+(XR-48.33).toFixed(3)}" height="${f(BOT-U-TT)}"/>`;   // outer frame: its top stays put
  o.push(U?`</g></g>${SG}${frame}</g>${T}${SG}`:frame);
  o.push(line(48.15,R2,XR,R2),line(48.15,R3,144.48,R3),line(48.15,R4,144.48,R4),line(cR,R4,XR,R4));
  [96.315,144.48,cR,kb].forEach(x=>o.push(line(x,R2,x,BOT)));
  [62.31,79.312,110.482,127.478].forEach(x=>o.push(line(x,R3,x,BOT)));
  rows.slice(1,-1).forEach(y=>{o.push(line(48.15,y,144.48,y),line(cR,y,XR,y));});
  o.push(`</g><g ${FONT} fill="#000">`);
  const top=S.imgMode==="auto"?S.idText:[S.idText,S.cardNo].map(s=>String(s||"").trim()).filter(Boolean).join(" · ");   // number goes in the panel when it is drawn
  if(!E) o.push(txt(tx,56.04,top,Math.min(8.98,tw/(textW(top,1,1)||1)),{bold:1,anchor:"middle"}));
  else { const ts=Math.min(20,tw/(textW(top,1,1)||1));   // large title: up to 20 pt, at the top of the taller row (v1.34)
    o.push(`</g></g><g ${FONT} fill="#000">`+txt(tx,TT+2.6+ts*0.716,top,f(ts),{bold:1,anchor:"middle"})+`</g>${T}<g ${FONT} fill="#000">`); }   // so it shows above the machine's card cover; shrunk only if it would overflow
  // HPC style (v1.65): Depths in the left table, Spaces in the right, as on HPC's cards (the two tables are the same shape)
  const swap=!!cardLayoutDef().edge, XS=[60.99,94.94,77.9], XD=[109.11,143.06,126.14];
  o.push(txt(49.56,R2+8.1,swap?"Depths":"Spaces",8.98,{bold:1}),txt(97.7,R2+8.1,swap?"Spaces":"Depths",8.98,{bold:1}));
  // Inch columns first, then mm (each heading keeps the inset it had in its original column).
  const hy=64.44+D;
  o.push(txt(66.04,hy,"Inch",5.89,{bold:1}),txt(84.56,hy,"mm",5.89,{bold:1}),txt(114.16,hy,"Inch",5.89,{bold:1}),txt(132.8,hy,"mm",5.89,{bold:1}));
  const cy=(R2+R4)/2+2.4;   // Series / Key Blank headings, centred down rows 2-3
  const hs=(t,w)=>{ const v=Math.min(7,(w-3)/(textW(t,1,1)||1)); return v>=7?7:f(v); };
  o.push(txt(cR+1.46,cy,S.colA,hs(S.colA,kb-cR),{bold:1}),txt(kb+1.42,cy,S.colB,hs(S.colB,XR-kb),{bold:1}));
  const base=i=>rows[i]+5.46;
  // Values with their decimal points: inches to 3 places without the leading zero (.335, 1.011), mm to 2 places (8.51).
  // Inch and mm cells are 17 pt wide and the numbers are right-aligned 1.4 pt in from the right grid line, so each number
  // may use 14.6 pt (1 pt clear of the left line). All numbers in both tables share one size, shrunk only if needed.
  const inTxt=v=>v.toFixed(3).replace(/^0\./,"."), has=c=>c.mm!=null&&!isNaN(c.mm);
  // mm column from the inch value rounded to a millionth (v1.55), so a value typed in mm or in inches prints the same digits
  const mmTxt=v=>(Math.round(v/25.4*1e6)/1e6*25.4).toFixed(2);
  const vals=[...sp,...dp].slice(0).filter(has).flatMap(c=>[inTxt(c.inch),mmTxt(c.mm)]);
  const ns=Math.min(5.89,14.6/Math.max(1e-9,...vals.map(s=>textW(s,1,0))));
  const put=(list,xs)=>list.slice(0,12).forEach((c,i)=>{
    o.push(txt(xs[0],base(i),c.lab,5.89,{anchor:"end"}));
    if(has(c)){o.push(txt(xs[1],base(i),mmTxt(c.mm),f(ns),{anchor:"end"}),txt(xs[2],base(i),inTxt(c.inch),f(ns),{anchor:"end"}));}
  });
  put(sp,swap?XD:XS); put(dp,swap?XS:XD);   // [label x, mm x, inch x]: inch column left of mm
  S.series.split(/\r?\n/).slice(0,12).forEach((ln,i)=>{
    const [a,b]=ln.split("|").map(s=>(s||"").trim());
    o.push(cellText(cR+1.44,kb-cR,rows[i],a),cellText(kb+1.42,XR-kb,rows[i],b));   // Key Blank column widened (divider moved from 301.73 to 294.5)
  });
  // Middle cell, under the jaw/stop panel: cutter, a rule, then cut-to-cut and depth increment, each a bold label
  // with its value on the line below, centred.
  const cut="Cutter: "+S.cutter; o.push(txt(cx,132,cut,Math.min(9.5,(W-8.92)/(textW(cut,1,1)||1)),{bold:1,anchor:"middle"}));
  // Printed the same whatever unit the values were typed in (v1.55): mm comes first only for a clean metric step.
  const inc=[["CUT TO CUT",stepText(cutStep(sp,"in"),"in")],["DEPTH INCREMENT",stepText(cutStep(dp,"in"),"in")]];
  const vs=Math.min(7.5,...inc.map(([,v])=>(W-6.92)/(textW(v,1,1)||1)));   // values bold, one size for both, as large as fits
  inc.forEach(([l,v],i)=>{ const y=145.5+i*17; o.push(txt(cx,y,l,5.6,{bold:1,anchor:"middle"}),txt(cx,y+8.2,v,vs,{bold:1,anchor:"middle"})); });
  o.push(`</g><g stroke="#000" stroke-width="${G.stroke}">`+line(144.48,137,cR,137)+`</g>`);
  if(S.imgMode==="auto") o.push(jawStopSVG());
  else if(S.imgMode==="custom"&&S.customImg) o.push(`<image x="146.88" y="61" width="${f(W-4.8)}" height="62" preserveAspectRatio="xMidYMid meet" href="${S.customImg}"/>`);
  if(U) o.push(`</g>`);
  return o.join("");
}
// Text width in points (Arial/Helvetica metrics, the same measure the PDF writer uses).
const _tw=document.createElement("canvas").getContext("2d");
function textW(s,size,bold){ _tw.font=`${bold?"bold ":""}1000px Arial, Helvetica, sans-serif`; return _tw.measureText(String(s)).width/1000*size; }
// Jaw and key-stop panel in the middle of the table (v1.19): "JAW A/B", and under it the stop in a slim rounded tag on one
// line. Shoulder = thin outline; horseshoe and red tip = solid black with white lettering (black only, so it prints in
// black and white and reads without colour). The tag is a path, not a rounded <rect>, so its corners survive in the PDF.
const STOP_PANEL={shoulder:{t:"SHOULDER STOP",fill:"none",ink:"#000"},
                  tip:{t:"HORSESHOE TIP STOP",fill:"#000",ink:"#fff"},
                  red:{t:"RED TIP STOP",fill:"#000",ink:"#fff"},
                  tipq:{t:"TIP STOP - WHICH?",fill:"#000",ink:"#fff"}};
function jawStopSVG(){
  if(cardLayoutDef().edge) return jawStopNarrow();
  const cx=191.94, P=STOP_PANEL[S.stop]||STOP_PANEL.shoulder, no=String(S.cardNo||"").trim(), jaw="JAW "+S.vice;
  // card number and jaw share one size on every card: 12.5 pt, which fits the longest numbers in the data ("HPC #: CMK41");
  // only a longer hand-typed number shrinks both lines further
  const js=Math.min(12.5,88/Math.max(textW(jaw,1,1),no?textW(no,1,1):0)), y1=no?79:92, y2=no?95:92;
  const s=Math.min(7.5,76/textW(P.t,1,1)), w=Math.min(86,textW(P.t,s,1)+12), h=s+7, r=h/2, y=no?110:107, x0=cx-w/2, y0=y-r;
  const tag=`M${f(x0+r)} ${f(y0)}H${f(x0+w-r)}A${f(r)} ${f(r)} 0 0 1 ${f(x0+w-r)} ${f(y0+h)}H${f(x0+r)}A${f(r)} ${f(r)} 0 0 1 ${f(x0+r)} ${f(y0)}Z`;
  return `<g ${FONT}>`+
    (no?`<text x="${f(cx)}" y="${y1}" font-size="${f(js)}" font-weight="bold" text-anchor="middle" fill="#000">${esc(no)}</text>`:"")+
    `<text x="${f(cx)}" y="${y2}" font-size="${f(js)}" font-weight="bold" text-anchor="middle" fill="#000">${esc(jaw)}</text>`+
    `<path d="${tag}" fill="${P.fill}" stroke="#000" stroke-width="0.7"/>`+
    `<text x="${f(cx)}" y="${f(y+s*0.36)}" font-size="${f(s)}" font-weight="bold" text-anchor="middle" fill="${P.ink}">${esc(P.t)}</text>`+
    `</g>`;
}

// The jaw/stop panel in the narrower centre box of the HPC-style layout (v1.59): the card number and JAW are sized
// separately (several card numbers go on two lines), and a stop name that would print under 6.5 pt on one line is put on
// two lines in a taller tag.
function jawStopNarrow(){
  const {cx,W}=chartGeom(), P=STOP_PANEL[S.stop]||STOP_PANEL.shoulder, no=String(S.cardNo||"").trim(), jaw="JAW "+S.vice;
  const js=Math.min(12.5,(W-7)/textW(jaw,1,1)), y1=no?79:92, y2=no?95:92, B={bold:1,anchor:"middle"};
  let num=""; if(no){ let ns=Math.min(12.5,(W-7)/textW(no,1,1));
    if(ns<9&&no.includes(",")){ const i=no.indexOf(",")+1, a=no.slice(0,i), b=no.slice(i).trim(); ns=Math.min(10,(W-7)/Math.max(textW(a,1,1),textW(b,1,1)));
      num=txt(cx,71,a,f(ns),B)+txt(cx,71+ns*1.15,b,f(ns),B); }
    else num=txt(cx,y1,no,f(ns),B); }
  let L=[P.t], s=Math.min(7.5,(W-19)/textW(P.t,1,1));
  if(s<6.5){ const w=P.t.split(" "); let best=null;
    for(let i=1;i<w.length;i++){ const a=w.slice(0,i).join(" "), b=w.slice(i).join(" "), m=Math.max(textW(a,1,1),textW(b,1,1)); if(!best||m<best.m) best={a,b,m}; }
    if(best){ L=[best.a,best.b]; s=Math.min(7.5,(W-17)/best.m); } }
  const tw=Math.max(...L.map(t=>textW(t,s,1))), w=Math.min(W-8,tw+12), h=L.length*s*1.1+6, r=Math.min(h/2,7.2), y=no?(L.length>1?111:110):107, x0=cx-w/2, y0=y-h/2;
  const tag=`M${f(x0+r)} ${f(y0)}H${f(x0+w-r)}A${f(r)} ${f(r)} 0 0 1 ${f(x0+w)} ${f(y0+r)}V${f(y0+h-r)}A${f(r)} ${f(r)} 0 0 1 ${f(x0+w-r)} ${f(y0+h)}H${f(x0+r)}A${f(r)} ${f(r)} 0 0 1 ${f(x0)} ${f(y0+h-r)}V${f(y0+r)}A${f(r)} ${f(r)} 0 0 1 ${f(x0+r)} ${f(y0)}Z`;
  return `<g ${FONT} fill="#000">`+num+txt(cx,y2,jaw,f(js),B)+`</g><path d="${tag}" fill="${P.fill}" stroke="#000" stroke-width="0.7"/>`+
    `<g ${FONT} fill="${P.ink}">`+L.map((t,i)=>txt(cx,y-(L.length-1)*s*0.55+i*s*1.1+s*0.36,t,f(s),B)).join("")+`</g>`;
}
function noteSVG(){
  const L=String(S.note||"").split(/\r?\n/).map(s=>s.trim()).filter(Boolean).slice(0,3); if(!L.length) return "";
  // HPC style: centred under the (narrower) chart and kept within its width
  const e=cardLayoutDef().edge, {tx,XR}=chartGeom(), x=e?f(tx):"191.9", fs=e?f(Math.min(6.2,(XR-52)/Math.max(...L.map(t=>textW(t,1,0))))):"6.2";
  return `<g ${FONT} fill="#000" font-size="${fs}" text-anchor="middle">`+L.map((s,i)=>`<text x="${x}" y="${f(178+TABLE_DROP+i*7.2)}">${esc(s)}</text>`).join("")+`</g>`;
}
// Warning printed when a depth or space tick shift is set, so whoever uses the card later knows the ticks were moved
// off the standard scale on purpose (e.g. to suit an uncalibrated machine). Boxed, inside the spaces arc, above the notch.
function shiftSVG(){
  const fmt=v=>`${v>0?"+":"-"}${Math.abs(v).toFixed(4).replace(/0$/,"").replace(/^0/,"")}" (${v>0?"+":"-"}${Math.abs(v*25.4).toFixed(2)} mm)`;
  const L=[["depthShift","Depth"],["spaceShift","Space"]].map(([k,n])=>[n,parseFloat(S[k])]).filter(([,v])=>isFinite(v)&&v)
    .map(([n,v])=>`${n} ticks shifted ${fmt(v)}`);
  if(!L.length) return "";
  const head="NON-STANDARD TICK MARKS", foot="Ticks are offset from the printed cut values.";
  const cx=192.02, bot=349, w=Math.max(textW(head,6.5,1),...L.map(s=>textW(s,5.6,0)),textW(foot,5,0))+8;
  const ys=[0,...L.map((_,i)=>8.2+i*6.8)], yf=ys[ys.length-1]+6.8, top=bot-(yf+10.2), y0=top+7.4;   // 7.4 pt to the first baseline, 2.8 pt under the last
  return `<rect x="${f(cx-w/2)}" y="${f(top)}" width="${f(w)}" height="${f(bot-top)}" fill="none" stroke="#000" stroke-width="0.6"/>`+
    `<g ${FONT} fill="#000">`+txt(cx,y0,head,6.5,{bold:1,anchor:"middle"})+
    L.map((s,i)=>txt(cx,y0+ys[i+1],s,5.6,{anchor:"middle"})).join("")+txt(cx,y0+yf,foot,5,{anchor:"middle"})+`</g>`;
}
function arcsSVG(sp,dp){
  const o=[], {D,I}=arcs(), part=!!cardLayoutDef().partialArcs; let {dots}=arcs(), dRange=null, sRange=null;
  o.push(`<g stroke="#000" stroke-width="${G.stroke}" fill="none">`);
  if(part){   // HPC style (v1.59): each arc only from a little before its first tick to a little past its last, dots at its ends
    dRange=partialRange(D,dp,G.depthTick,1,G.depthArc); sRange=partialRange(I,sp,G.spaceTick,-1,G.spaceArc);
    const seg=(A,[b0,b1])=>{ const p0=polar(A,A.r,b0), p1=polar(A,A.r,b1); return {d:`M${f(p0[0])} ${f(p0[1])}A${A.r} ${A.r} 0 ${b1-b0>180?1:0} 1 ${f(p1[0])} ${f(p1[1])}`, ends:[p0,p1]}; };
    const a=seg(D,dRange), b=seg(I,sRange); o.push(`<path d="${a.d}"/><path d="${b.d}"/>`); dots=[...a.ends,...b.ends];
  } else {
    // full arcs: the template's, unless a tick on the card lies past an end (arcSpan); that end and its dot then move
    const ds=arcSpan(D,dp,G.depthArc), ss=arcSpan(I,sp,G.spaceArc);
    const full=(A,[b0,b1],F,big,iR,iL)=>{ if(b0===F.a0&&b1===F.a1) return `<path d="M${A.p0[0]} ${A.p0[1]}A${A.r} ${A.r} 0 ${big} 1 ${A.p1[0]} ${A.p1[1]}"/>`;
      const p0=polar(A,A.r,b0), p1=polar(A,A.r,b1); if(b1!==F.a1) dots[iR]=p1; if(b0!==F.a0) dots[iL]=p0;
      return `<path d="M${f(p0[0])} ${f(p0[1])}A${A.r} ${A.r} 0 ${b1-b0>180?1:0} 1 ${f(p1[0])} ${f(p1[1])}"/>`; };
    dots=dots.slice(); o.push(full(D,ds,G.depthArc,0,0,1),full(I,ss,G.spaceArc,1,2,3));
  }
  dp.forEach(c=>{ if(c.ang==null) return; const a=polar(D,G.depthTick.r0,c.ang),b=polar(D,G.depthTick.r1,c.ang); o.push(`<line class="dtick" data-lab="${esc(c.lab)}" x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`);});
  sp.forEach(c=>{ if(c.ang==null) return; const T=G.spaceTick, a=polar(I,T.r0,c.ang), b=polar(I,T.r1,c.ang);
    o.push(`<line class="stick" data-lab="${esc(c.lab)}" x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`);
    const off=Number(S.wideOff)*72;   // inches -> points
    // Widen lines (v1.48) point at the arc centre like the ticks, so they read square to the arc as the machine's pointer
    // does; each is turned from its tick by the angle that puts it the side-line distance away halfway up the line.
    if(S.wideLines && off>0){
      const rm=(T.r0+T.side)/2, d=Math.asin(Math.min(1,off/rm))*180/Math.PI;
      [1,-1].forEach(s=>{ const p0=polar(I,T.r0,c.ang+s*d), p1=polar(I,T.side,c.ang+s*d); o.push(line(p0[0],p0[1],p1[0],p1[1])); });
    }
  });
  o.push(`</g><g fill="#000">`);
  dots.forEach(([x,y])=>o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${G.dotR}"/>`));
  o.push(`</g><g ${FONT} fill="#000">`);
  // Each number sits labelGap beyond its tick's end, measured to the near side of the number's box along the tick's line,
  // so wide numbers on steep ticks keep the same gap as upright ones at the top (v1.53).
  const lab=(arc,T,c)=>{ const s=G.labelSize, ext=textW(c.lab,s,0)*Math.abs(Math.sin(rad(c.ang)))+0.716*s*Math.abs(Math.cos(rad(c.ang)));
    const p=polar(arc,T.r1+G.labelGap+ext/2,c.ang); o.push(txt(p[0],p[1]+0.348*s,c.lab,s,{anchor:"middle"})); };
  dp.forEach(c=>c.ang!=null&&lab(D,G.depthTick,c)); sp.forEach(c=>c.ang!=null&&lab(I,G.spaceTick,c));
  dp.forEach(c=>{ if(c.ang==null||!c.alt) return; const p=altLabelPos(D,c,G.depthTick); o.push(txt(p.x,p.y,c.alt,G.depthAlt.size,{anchor:"middle"})); });
  sp.forEach(c=>{ if(c.ang==null||!c.alt) return; const p=altLabelPos(I,c,G.spaceTick,-1); o.push(txt(p.x,p.y,c.alt,G.depthAlt.size,{anchor:"middle"})); });
  // Arc names, centred just under the top of each arc (ticks and their numbers are all outside the arcs).
  if(!part) o.push(txt(D.cx,D.cy-D.r+G.arcName.dy,"DEPTHS",G.arcName.size,{bold:1,anchor:"middle"}),
         txt(I.cx,I.cy-I.r+G.arcName.dy,"SPACES",G.arcName.size,{bold:1,anchor:"middle"}));
  else { const box=labelBoxes(D,I,sp,dp); o.push(arcNameAt(D,dRange,"DEPTHS",box,I),arcNameAt(I,sRange,"SPACES",box,null)); }
  o.push(`</g>`);
  return o.join("");
}

// Partial arcs (HPC style, v1.59). PARTIAL_EXT: how far (pt) each arc runs past its outermost tick, alternative label or
// widen line; never past the arc's full ends.
const PARTIAL_EXT=14;
// Is (x,y) on the card, at least m points inside its outline (edges, rounded bottom corners, notch) and above the bottom text? With the HPC-style
// layout the LOCATION box counts as off the card too.
const NOTCH=[[143.062,426.6],[178.995,361.057],[191.872,355.103],[204.81,361.125],[240.81,426.6]];
function onCard(x,y,m=0){ const C=G.card, R=G.cornerR;
  if(x<C.x0+m||x>C.x1-m||y<C.y0-titleExtra()+m||y>C.y1-8.6-m) return false;   // (the bottom 8.6 pt hold the card's bottom text)
  if(y>C.y1-R){ if(x<C.x0+R&&Math.hypot(x-(C.x0+R),y-(C.y1-R))>R-m) return false; if(x>C.x1-R&&Math.hypot(x-(C.x1-R),y-(C.y1-R))>R-m) return false; }
  let ins=false; for(let i=0,j=NOTCH.length-1;i<NOTCH.length;j=i++){ const [xi,yi]=NOTCH[i],[xj,yj]=NOTCH[j]; if(((yi>y)!==(yj>y))&&x<(xj-xi)*(y-yi)/(yj-yi)+xi) ins=!ins; }
  if(ins) return false;
  for(let i=0;i<NOTCH.length-1;i++){ const [ax,ay]=NOTCH[i],[bx,by]=NOTCH[i+1],dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy))); if(Math.hypot(x-ax-t*dx,y-ay-t*dy)<m) return false; }
  if(cardLayoutDef().edge&&x>C.x1-22-m&&y>300-m&&y<402+m) return false;   // LOCATION box
  return true; }
// The ends of an arc (degrees): the template's, unless a tick that is on the card lies past one; then that end goes just
// past the tick (ARC_PAST pt), but only as far as the arc and its end dot stay on the card.
const ARC_PAST=5;
function arcSpan(A,list,full){
  let e0=full.a0, e1=full.a1; const past=ARC_PAST/A.r*180/Math.PI, step=0.05, m=G.dotR+0.75;
  const ok=a=>{ const q=polar(A,A.r,a); return onCard(q[0],q[1],m); };
  for(const c of list){ if(c.ang==null) continue; const q=polar(A,A.r,c.ang); if(!onCard(q[0],q[1],0)) continue;
    if(c.ang>full.a1&&c.ang+past>e1) e1=c.ang+past; if(c.ang<full.a0&&c.ang-past<e0) e0=c.ang-past; }
  if(e1>full.a1){ let a=full.a1; while(a+step<=e1&&ok(a+step)) a+=step; e1=a; }
  if(e0<full.a0){ let a=full.a0; while(a-step>=e0&&ok(a-step)) a-=step; e0=a; }
  return [e0,e1]; }
function partialRange(A,list,T,dir,full){
  const off=Number(S.wideOff)*72, angs=[];
  list.forEach(c=>{ if(c.ang==null) return; angs.push(c.ang);
    if(c.alt) angs.push(altLabelPos(A,c,T,dir).reach);
    if(T===G.spaceTick&&S.wideLines&&off>0){ const rm=(T.r0+T.side)/2, d=Math.asin(Math.min(1,off/rm))*180/Math.PI; angs.push(c.ang-d,c.ang+d); } });
  const [s0,s1]=arcSpan(A,list,full);
  if(!angs.length) return [s0,s1];
  const e=PARTIAL_EXT/A.r*180/Math.PI; return [Math.max(s0,Math.min(...angs)-e), Math.min(s1,Math.max(...angs)+e)];
}
// Boxes round every tick and number, so an arc's name can be put where it clears them.
function labelBoxes(D,I,sp,dp){ const B=[];
  const add=(A,T,c)=>{ if(c.ang==null) return; const s=G.labelSize, w=textW(c.lab,s,0), ext=w*Math.abs(Math.sin(rad(c.ang)))+0.716*s*Math.abs(Math.cos(rad(c.ang)));
    const p=polar(A,T.r1+G.labelGap+ext/2,c.ang); B.push([p[0]-w/2,p[1]-0.36*s,p[0]+w/2,p[1]+0.36*s]);
    for(const r of [T.r0,(T.r0+T.r1)/2,T.r1]){ const q=polar(A,r,c.ang); B.push([q[0]-0.5,q[1]-0.5,q[0]+0.5,q[1]+0.5]); } };
  dp.forEach(c=>add(D,G.depthTick,c)); sp.forEach(c=>add(I,G.spaceTick,c)); return B; }
// An arc's name on a partial arc: at the top as usual if the drawn arc reaches it and it's clear, else the nearest clear spot
// just inside the drawn part, working out from its middle. inner = the arc it must stay outside of (the spaces arc for DEPTHS).
function arcNameAt(A,[b0,b1],name,boxes,inner){
  const s=G.arcName.size, nw=textW(name,s,1), nh=5.2, GAP=3.5;   // GAP: clear space (pt) between the name and its own arc (v1.63)
  const free=(x,y)=>{ const b=[x-nw/2-1.5,y-nh/2-1.5,x+nw/2+1.5,y+nh/2+1.5], c=[[x-nw/2,y-nh/2],[x+nw/2,y-nh/2],[x-nw/2,y+nh/2],[x+nw/2,y+nh/2]];
    if(c.some(([px,py])=>Math.hypot(px-A.cx,py-A.cy)>A.r-GAP||!onCard(px,py,1))) return false;   // wholly inside its arc, on the card, clear of the notch
    if(inner) for(const [px,py] of [[b[0],b[1]],[b[2],b[1]],[b[0],b[3]],[b[2],b[3]]]) if(Math.hypot(px-inner.cx,py-inner.cy)<inner.r+2) return false;
    return !boxes.some(q=>q[0]<b[2]&&q[2]>b[0]&&q[1]<b[3]&&q[3]>b[1]); };
  const top=[A.cx,A.cy-A.r+G.arcName.dy-2.5]; let pos=(b0<-6&&b1>6&&free(...top))?top:null;
  const m=(b0+b1)/2;
  for(let k=0;!pos&&k<=40;k++) for(const sg of [1,-1]){ const a=m+sg*k*(b1-b0)/80; if(a<b0||a>b1) continue;
    for(let dr=12;dr<=32;dr+=2){ const p=polar(A,A.r-dr,a); if(free(p[0],p[1])){ pos=p; break; } } if(pos) break; }
  if(!pos) pos=top;
  return txt(pos[0],pos[1]+2.5,name,s,{bold:1,anchor:"middle"});
}
// The HPC-style edge band (v1.59): down the card's right edge, read with the card turned right edge up (as when filed in a
// folder): a box with the title (two lines when that's bigger), a CARD box with the first HPC number (empty if none), and a
// LOCATION write-in box at the bottom. Positions keep clear of every card's ticks and numbers (checked against the database).
function edgeBandSVG(){
  const n=((String(S.cardNo||"").match(/HPC #:\s*([^,;\s]+)/)||[])[1]||""), y0=3.2, y1=27, tx0=47.6, tx1=206, cx1=242, CAP=0.716;
  const title=String(S.idText||"").trim(), Lw=tx1-3-51, H=y1-y0-4;
  let t={s:Math.min(12,Lw/(textW(title,1,1)||1),H/CAP*0.92),lines:[title]};
  const w=title.split(/\s+/); let two=null;
  for(let i=1;i<w.length;i++){ const a=w.slice(0,i).join(" "), b=w.slice(i).join(" "), sz=Math.min(12,Lw/Math.max(textW(a,1,1),textW(b,1,1)),H/CAP*0.42); if(!two||sz>two.s) two={s:sz,lines:[a,b]}; }
  if(two&&two.s>t.s*1.2) t=two;
  const h=t.s*CAP, gap=t.s*0.32, mid=(y0+y1)/2, B={bold:1};
  const tt=t.lines.length===1 ? txt(51,mid+h/2,t.lines[0],f(t.s),B)
    : txt(51,mid-(2*h+gap)/2+h,t.lines[0],f(t.s),B)+txt(51,mid+(2*h+gap)/2,t.lines[1],f(t.s),B);
  const o=[`<g fill="none" stroke="#000" stroke-width="0.6"><rect x="${tx0}" y="${y0}" width="${cx1-tx0}" height="${y1-y0}"/>${line(tx1,y0,tx1,y1)}`,
    `<rect x="300" y="4" width="102" height="18.5"/></g><line x1="303" y1="19" x2="399" y2="19" stroke="#000" stroke-width="0.4"/>`,
    `<g ${FONT} fill="#000">`,tt,txt((tx1+cx1)/2,y0+7.6,"CARD",5.6,{bold:1,anchor:"middle"}),
    n?txt((tx1+cx1)/2,y1-4,n,f(Math.min(9,(cx1-tx1-5)/textW(n,1,1))),{bold:1,anchor:"middle"}):"",
    txt(303,10.2,"LOCATION",5,{bold:1}),`</g>`];
  return `<g transform="translate(${G.card.x1} 0) rotate(90)">${o.join("")}</g>`;
}
// Alternative depth label (v1.49), as on HPC's C55: small, upright, just above the arc on the clockwise side of the tick.
// Returns the text's centre x and baseline y, plus its half width and the angle (deg) its far edge reaches along the arc.
// dir 1 = clockwise side (depths, toward the next depth), -1 = counter-clockwise side (spaces, toward the next space).
function altLabelPos(D,c,T=G.depthTick,dir=1){
  const A=G.depthAlt, r=T.r0+A.up, nx=Math.cos(rad(c.ang)), ny=Math.sin(rad(c.ang)), p=polar(D,r,c.ang);
  // the upright text's size across the tick: its width where the tick is upright, its height where the tick lies on its side
  const e=textW(c.alt,A.size,0)*Math.abs(nx)+0.72*A.size*Math.abs(ny), d=dir*(A.gap+e/2);
  return {x:p[0]+d*nx, y:p[1]+d*ny+0.35*A.size, hw:e/2, reach:c.ang+dir*(A.gap+e)/r*180/Math.PI};
}
const rulerUnit=()=>{ try{ return localStorage.getItem("hpcEditUnit")==="mm"?"mm":"in"; }catch(e){ return "in"; } };   // units chosen for editing
// Scale-check rulers (v1.57): one horizontal ruler under the card and one vertical ruler down the page, in the units chosen
// (the Card Maker's "Edit values in", shared with the Database Editor): inches = 6 in across and 9 in down, millimetres = 150 mm across and 225 mm down -
// the same lengths along the same sides of the paper as the Print List's landscape rulers (v1.62: was 7 in / 170 mm across, 220 mm down).
const RULER={h:6, v:9, hmm:150, vmm:225, vx:570};   // inch lengths, mm lengths, vertical ruler x (pt)
const rulerLen=u=>u==="mm"?{h:RULER.hmm,v:RULER.vmm,word:"mm",hp:RULER.hmm*72/25.4,vp:RULER.vmm*72/25.4}:{h:RULER.h,v:RULER.v,word:"in",hp:RULER.h*72,vp:RULER.v*72};
// part "h": the horizontal ruler and caption under the card (drawn with the card, so they move with it);
// part "v": the vertical ruler at the right, centred on the page by itself. Omitted: both.
const RULER_BOTTOM=496;   // lowest point of the horizontal ruler's numbers, in the card's own coordinates
function rulerSVG(part,u=rulerUnit()){
  const H=part!=="v", V=part!=="h", L=rulerLen(u), mmU=u==="mm", step=mmU?72/25.4:4.5, n=mmU?{h:L.h,v:L.v}:{h:L.h*16,v:L.v*16};
  const tick=i=>mmU?(i%10===0?12:i%5===0?8:4):(i%16===0?12:i%8===0?9:i%4===0?7:i%2===0?5:3), every=mmU?10:16;
  const o=[`<g stroke="#000" stroke-width="0.5" fill="none">`], x0=G.card.x0, y0=part==="v"?(792-L.vp)/2:G.card.y0, y=470, vx=RULER.vx;
  if(H){ o.push(line(x0,y,x0+L.hp,y)); for(let i=0;i<=n.h;i++){const x=x0+i*step; o.push(line(x,y,x,y+tick(i)));} }
  if(V){ o.push(line(vx,y0,vx,y0+L.vp)); for(let i=0;i<=n.v;i++){const yy=y0+i*step; o.push(line(vx,yy,vx-tick(i),yy));} }
  o.push(`</g><g ${FONT} fill="#000">`);
  const lab=(i,last)=>String(i/every*(mmU?10:1))+(i===last?" "+L.word:"");
  if(H) for(let i=0;i<=n.h;i+=every) o.push(txt(x0+i*step,y+22,lab(i,n.h),7,{anchor:"middle"}));
  if(V) for(let i=0;i<=n.v;i+=every) o.push(txt(vx-16,y0+i*step+2.5,lab(i,n.v),7,{anchor:"end"}));
  if(H){ o.push(txt(x0,y-16,`Scale check: the horizontal ruler should measure exactly ${L.h} ${L.word}, and the vertical ruler exactly ${L.v} ${L.word}.`,7));
    o.push(txt(x0,y-7,"If they don't, enter what you measured under Printer scale correction and print again. Cut along the card outline.",7)); }
  o.push(`</g>`);
  return o.join("");
}
// Printer correction from measured rulers: the nominal length in the unit the user measured in (u2), for rulers printed in u.
const rulerNominal=(u,u2)=>{ const L=rulerLen(u), hmm=u==="mm"?L.h:L.h*25.4, vmm=u==="mm"?L.v:L.v*25.4; return u2==="mm"?{h:hmm,v:vmm}:{h:hmm/25.4,v:vmm/25.4}; };
const rulerLabel=(u,u2)=>{ const L=rulerLen(u); return {h:`Horizontal ${L.h} ${L.word} ruler measured (${u2})`,v:`Vertical ${L.v} ${L.word} ruler measured (${u2})`}; };

// ---------- Printer scale correction (a printer setting, kept apart from card designs) ----------
let P={sx:100,sy:100};
try{ const p=JSON.parse(localStorage.getItem("hpcCardMakerPrinter")||"null"); if(p) P={sx:+p.sx||100,sy:+p.sy||100}; }catch(e){}
const clampPct=v=>Math.min(110,Math.max(90,+v||100));
function savePrinter(){ try{localStorage.setItem("hpcCardMakerPrinter",JSON.stringify(P));}catch(e){} }

// Large title layout: a page-wide preference, not part of a design (see CARD_LAYOUTS below).
const BIG_TITLE_EXTRA=27;   // 3/8" added to the card's top edge and to the title row (1/4" before v1.35, 1/2" in v1.35-1.39)
// Portrait sheets: how far the card (and the horizontal rulers under it, when printed) move down the page so they are
// centred top to bottom, whatever the title height. The card itself is not changed by this.
const pageShift=withRuler=>(792-((withRuler?RULER_BOTTOM:G.card.y1)-cardTop()))/2-cardTop();
// Card layouts (v1.59), a page-wide printing preference like the large title before it, shared by the Card Maker and the
// Print List (localStorage "hpcCardLayout"). Each page offers them in a drop-down built from this list, so a new layout
// only needs an entry here (and its drawing). titleExtra: points added above the card's top edge; edge: the HPC-style
// edge band and narrower centre box; partialArcs: arcs drawn only as far as they're used.
const CARD_LAYOUTS=[
  {id:"regular", name:"Regular", tip:"The standard card."},
  {id:"large", name:"Large title", titleExtra:BIG_TITLE_EXTRA, tip:"The card is 3/8 inch taller at the top, with a larger title printed at the top of the taller title row (readable above the machine's card cover)."},
  {id:"hpc", name:"HPC style (title on the right edge)", edge:true, partialArcs:true, tip:"Like HPC's own cards: the title and HPC number in boxes down the right edge, so they show when the cards are filed in a folder, a LOCATION box, and partial arcs. Same card size; the ticks don't move."}
];
let cardLayout="regular";
try{ const v=localStorage.getItem("hpcCardLayout"); cardLayout=CARD_LAYOUTS.some(l=>l.id===v)?v:(localStorage.getItem("hpcBigTitle")==="1"?"large":"regular"); }catch(e){}
function cardLayoutDef(){ return CARD_LAYOUTS.find(l=>l.id===cardLayout)||CARD_LAYOUTS[0]; }
// save=false: preview only (the Database Editor)
function setCardLayout(id,save=true){ if(!CARD_LAYOUTS.some(l=>l.id===id)) id="regular"; cardLayout=id;
  if(save) try{ localStorage.setItem("hpcCardLayout",id); localStorage.removeItem("hpcBigTitle"); }catch(e){} }
// Fill a <select> with the layouts and keep it in step: onChange(id) is called after the choice is made.
function layoutSelect(sel,onChange,save=true){
  sel.innerHTML=CARD_LAYOUTS.map(l=>`<option value="${l.id}" title="${esc(l.tip)}">${esc(l.name)}</option>`).join("");
  sel.value=cardLayout; sel.title=cardLayoutDef().tip;
  sel.addEventListener("change",()=>{ setCardLayout(sel.value,save); sel.title=cardLayoutDef().tip; onChange&&onChange(cardLayout); });
}
const titleExtra=()=>cardLayoutDef().titleExtra||0;
const cardTop=()=>G.card.y0-titleExtra();
// The outline with its top edge raised; everything from the arcs down is the template's own.
const outlinePath=()=>G.outline.replace(/^M([\d.]+) ([\d.]+)/,(m,x,y)=>`M${x} ${f(+y-titleExtra())}`);
// mode: "screen" (preview), "print" (printer correction applied), "svg" (true size file)
// The card itself (outline, bottom text, table, notes, arcs, shift warning) in page coordinates, for the card in S.
// Used by buildSVG here and by the print-list page, which places several cards on one sheet.
function cardBody(){
  const sp=cuts("spaces"), dp=cuts("depths");
  return `<path d="${outlinePath()}" fill="none" stroke="#000" stroke-width="${G.stroke}"/>`+versionSVG()+
    tableSVG(sp,dp)+noteSVG()+arcsSVG(sp,dp)+shiftSVG()+(cardLayoutDef().edge?edgeBandSVG():"");
}
// Run fn with S set to another card's state (the drawing functions all read S), then put S back.
function withCard(state,fn){ const old=S; S=state; try{ return fn(); } finally{ S=old; } }
function buildSVG(mode="screen"){
  const page=mode!=="screen";
  const full = page || !!(document.getElementById("optFull")||{}).checked;
  const withRuler=full&&S.ruler, sh=pageShift(withRuler), vb = full ? "0 0 612 792" : `30 ${f(30-titleExtra()+sh)} 324 ${f(410+titleExtra())}`;
  const size = page ? 'width="8.5in" height="11in"' : '';
  // Printer correction scales about the middle of the sheet, so the centred card stays centred.
  const sx=P.sx/100, sy=P.sy/100, x0=306, y0=396;
  const tf = mode==="print" && (sx!==1||sy!==1) ? ` transform="translate(${x0} ${y0}) scale(${sx} ${sy}) translate(${-x0} ${-y0})"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" ${size}>`+
    `<rect x="0" y="0" width="612" height="792" fill="#fff"/><g${tf}><g transform="translate(0 ${f(sh)})">`+
    cardBody()+(withRuler?rulerSVG("h"):"")+`</g>`+(withRuler?rulerSVG("v"):"")+`</g></svg>`;
}


// ================= CARD FINDER =================
// Searches the card database (Blitz_Card_Database.js, one record per card). Every typed word must appear somewhere in the
// record: card #, DSD #, Blitz card, Ilco #, title, maker, other names, key blanks, cutter, jaw, key stop, status, or a value.
const DSD_DATA=window.BLITZ_CARD_DATA||null, DSD=(DSD_DATA&&DSD_DATA.records)||[];   // (DSD = the card records; name kept from before)
const STOP_TXT={shoulder:"shoulder",tip:"horseshoe tip stop",red:"red tip stop","tip?":"tip stop (which one to check)"};
const STOP_OF={shoulder:"shoulder",tip:"tip",red:"red","tip?":"tipq"};
function cardState(r){
  const s=blankState(), stop=STOP_OF[r.stop]||"shoulder";
  Object.assign(s,{cat:r.category||"lock", idText:r.title||"", cardNo:r.blitz?"HPC #: "+r.blitz:"", dsd:r.dsd||"", cardId:String(r.id),
    cutter:r.cutter||"", vice:r.jaw||"A", stop,
    align:{tip:"Align Black tip stop",red:"Align Red tip stop",tipq:"Align tip stop"}[stop]||"Align Shoulder",
    spaceUnit:"in", depthUnit:"in", spaces:r.spaces.map(x=>[...x]), depths:r.depths.map(x=>[...x]),   // a third value = alternative label
    series:seriesFromRecord(r),   // Series and Key Blank columns, row by row
    note:(r.notes||[]).join("\n"),                                                         // notes print on the card; info doesn't
    ...(isFinite(parseFloat(r.wide))&&parseFloat(r.wide)>0?{wideLines:true,wideOff:String(r.wide).trim()}:{}),   // widen lines (v1.47)
    source:{id:r.id,dsd:r.dsd,blitz:r.blitz,title:r.title,status:r.status,flags:r.flags||[],info:r.info||[],jaw:r.jaw,stop:r.stop}});
  return s;
}
const dsdState=cardState;   // older name
// The other way round (v1.58): a card as the Card Maker holds it (a design) -> the database's fields, for "Add to database"
// in the Card Maker and "Import design" in the Database Editor. Returns {rec, lost}: lost names what a database card can't
// hold (tick shifts, other-jaw ticks, a custom panel, column headings), which stays only in the design.
function stateToRecord(s){
  const inch=(v,unit)=>{ const mm=parseVal(v,unit); if(mm===null||isNaN(mm)) return String(v??"").trim();
    const x=mm/25.4, r3=Math.round(x*1000)/1000, use=Math.abs(x-r3)<0.00005?r3:Math.round(x*10000)/10000;
    return (use<0?"-":"")+Math.abs(use).toFixed(Math.abs(use-r3)<1e-9?3:4).replace(/^0\./,"."); };
  const rows=(L,unit)=>(L||[]).filter(r=>String(r[0]??"").trim()||String(r[1]??"").trim()).map(([l,v,alt])=>{ const o=[String(l??"").trim(),inch(v,unit)]; if(String(alt??"").trim()) o.push(String(alt).trim()); return o; });
  const sr=seriesRows(s.series||""), col=i=>{ const a=sr.map(r=>String(r[i]??"").trim()); while(a.length&&!a[a.length-1]) a.pop(); return a.join("; "); };
  const notes=noteLines(s.note);
  const rec={title:String(s.idText||"").trim(), dsd:String(s.dsd||"").trim(), blitz:((String(s.cardNo||"").match(/HPC #:\s*(\S+)/)||[])[1]||""),
    category:CAT_NAMES[s.cat]?s.cat:"lock", series:col(0), blanks:col(1), jaw:s.vice==="B"?"B":"A",
    stop:{shoulder:"shoulder",tip:"tip",red:"red",tipq:"tip?"}[s.stop]||"shoulder", cutter:String(s.cutter||"").trim(),
    wide:s.wideLines&&parseFloat(s.wideOff)>0?String(s.wideOff).trim():"", spaces:rows(s.spaces,s.spaceUnit), depths:rows(s.depths,s.depthUnit),
    notes, readTipToBow:notes.some(n=>/\btip to bow\b/i.test(n))};
  const lost=[s.tickVice&&s.tickVice!==s.vice?"depth ticks placed for the other jaw":"", parseFloat(s.depthShift)?"depth tick shift":"", parseFloat(s.spaceShift)?"space tick shift":"",
    s.imgMode&&s.imgMode!=="auto"?"jaw/stop panel setting":"", (s.colA&&s.colA!=="Series")||(s.colB&&s.colB!=="Key Blank")?"column headings":""].filter(Boolean);
  return {rec,lost}; }
// For a card that came from the database (its card #): the database fields the card now differs in, compared with how
// that card is drawn from the database (extras included), so only real edits count. {rec, lost, dbRec, changes}.
function designForDatabase(s){
  const {rec,lost}=stateToRecord(s), dbRec=s.cardId?DSD.find(r=>String(r.id)===String(s.cardId).trim()):null, changes={};
  if(dbRec){ const was=stateToRecord(withExtras(cardState(dbRec),"id:"+dbRec.id)).rec;
    Object.keys(rec).forEach(k=>{ if(k!=="readTipToBow"&&JSON.stringify(rec[k])!==JSON.stringify(was[k])) changes[k]=rec[k]; }); }
  return {rec,lost,dbRec,changes}; }
// Hand a card to the Database Editor (it applies it as an unsaved change; see the editor's applyImport). Asks whether to
// update the card it came from or add it as a new card. Returns false if cancelled.
function cardToDatabase(s,where){
  const {rec,lost,dbRec,changes}=designForDatabase(s);
  if(!rec.title) return alert("Give the card a title first."), false;
  if(!rec.spaces.length||!rec.depths.length) return alert("The card needs at least one space and one depth."), false;
  if(lost.length&&!confirm(`A database card can't hold: ${lost.join(", ")}. Those stay only in the design (keep it with Save design).\n\nContinue?`)) return false;
  const date=new Date().toLocaleDateString("en-CA"); let msg=null;
  if(dbRec){ const n=Object.keys(changes);
    if(n.length&&confirm(`This card is card #${dbRec.id} (${dbRec.title}).\n\nOK = update card #${dbRec.id} with your changes (${n.join(", ")})\nCancel = add it as a new card instead`))
      msg={kind:"correction",id:dbRec.id,changes,note:`Updated ${date} from ${where} (${n.join(", ")})`};
    else if(!n.length&&!confirm(`This is card #${dbRec.id} and nothing has been changed from the database.\n\nOK = add a copy as a new card\nCancel = do nothing`)) return false; }
  if(!msg) msg={kind:"new",card:rec,source:8,status:"imported",flags:[],note:`Made ${date} in ${where}`+(dbRec?` (copied from card #${dbRec.id})`:"")};
  try{ localStorage.setItem("hpcEditorImport",JSON.stringify({...msg,at:Date.now()})); }catch(e){ alert("This browser isn't keeping page data, so the card can't be handed to the Database Editor."); return false; }
  return true; }
// The chart's Series / Key Blank rows from a record (v1.51): "series" and "blanks" are each split at semicolons and paired
// row by row; an empty entry keeps its row (so the two columns can be lined up), trailing empty rows are dropped, and
// key blanks that just say "etc" are left out.
function cellList(t,dropEtc){ let a=String(t||"").split(";").map(x=>x.trim()); if(dropEtc) a=a.filter(x=>!/^etc\.?$/i.test(x)); while(a.length&&!a[a.length-1]) a.pop(); return a; }
function seriesFromRecord(r){ const a=cellList(r.series), b=cellList(r.blanks,true), n=Math.max(a.length,b.length);
  return Array.from({length:n},(_,i)=>(a[i]||"")+" | "+(b[i]||"")).join("\n"); }

// ================= EXTRAS (HPC_Card_Extras.js) =================
// Optional hand-kept file beside the page: per-card series list, column headings and cut labels that replace the data's
// own, plus the card notes. Kept apart from the card database. Keys: "id:34" (the card #); keys from before the database
// ("dsd:40", "card:C45") are read as their card's id key. Cut labels are mapped from the data's label to the new one.
const keyedExtras=o=>{ const r={}; for(const [k,v] of Object.entries(o||{})) if(k.startsWith("id:")) r[k]=v;
  for(const [k,v] of Object.entries(o||{})) if(!k.startsWith("id:")&&!(cardKey(k) in r)) r[cardKey(k)]=v; return r; };   // old keys -> id
const EXTRAS=keyedExtras(window.HPC_CARD_EXTRAS), EXTRAS_FOUND=!!window.HPC_CARD_EXTRAS;
// A data file that loaded but set nothing has an error in it (one stray comma stops the whole file). The pages mark each
// file's script tag with onload (HPC_FILES), so a file that is missing is told apart from one that can't be read.
const EXTRAS_UNREADABLE=!!(window.HPC_FILES&&HPC_FILES.extras&&!window.HPC_CARD_EXTRAS);
const FILE_PROBLEMS=[
  ...(window.HPC_FILES&&HPC_FILES.data&&!window.BLITZ_CARD_DATA?["Blitz_Card_Database.js is in the folder but can't be read (an error in the file), so the finder has no cards to search."]:[]),
  ...(EXTRAS_UNREADABLE?["HPC_Card_Extras.js is in the folder but can't be read, so no extras (titles, series, notes…) are applied. Look for a typo such as a stray or missing comma in the line you last changed, save it and reload this page."]:[])];
const PENDING_KEY="hpcCardExtrasPending";   // saves not yet written to the file (null = entry removed)
let pending={};
const savePending=()=>{ try{ localStorage.setItem(PENDING_KEY,JSON.stringify(pending)); }catch(e){} };
// Browser-only changes ("pending": saved with Save to extras but not yet written to the file, e.g. in a browser that can't
// write files) are applied over the file. Any the file already holds are dropped, so once the file is updated - by Save to
// extras or by pasting a copied line - the browser copy stops overriding it. (Not done while the file can't be read.)
const FILE_EXTRAS=keyedExtras(window.HPC_CARD_EXTRAS);
if(EXTRAS_EDITING){ try{ pending=keyedExtras(JSON.parse(localStorage.getItem(PENDING_KEY)||"{}")||{}); }catch(e){}
  if(window.HPC_CARD_EXTRAS){ let n=0; for(const k of Object.keys(pending)) if(JSON.stringify(pending[k]??null)===JSON.stringify(FILE_EXTRAS[k]??null)){ delete pending[k]; n++; } if(n) savePending(); }
  Object.entries(pending).forEach(([k,v])=>{ if(v) EXTRAS[k]=v; else delete EXTRAS[k]; }); }
// The cards whose extras come from this browser instead of the file, and a way to throw those away (back to the file).
const pendingNames=()=>Object.keys(pending).map(k=>extrasName(k));
function discardPending(){ for(const k of Object.keys(pending)){ if(k in FILE_EXTRAS) EXTRAS[k]=FILE_EXTRAS[k]; else delete EXTRAS[k]; }
  pending={}; savePending(); if(typeof FIND_ITEMS!=="undefined") FIND_ITEMS.forEach(setHay); }
// Which extras fields an entry sets, in plain words (for showing where a card's title, series etc. came from).
const extrasFields=x=>x?[x.title!=null&&"title",x.series&&"series",(x.colA!=null||x.colB!=null)&&"headings",x.note!=null&&"notes",(x.spaceLabels||x.depthLabels)&&"cut labels",x.cat&&"category",x.wide!=null&&"widen lines"].filter(Boolean):[];
const seriesRows=txt=>String(txt||"").split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>{ const i=l.indexOf("|"); return i<0?[l]:[l.slice(0,i).trim(),l.slice(i+1).trim()]; });
const seriesText=rows=>rows.map(r=>r[1]?r[0]+" | "+r[1]:r[0]).join("\n");
const LABEL_FIELDS=[["spaces","spaceLabels"],["depths","depthLabels"]];
const noteLines=txt=>String(txt||"").split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
const extrasName=k=>{ k=cardKey(k); const id=k.startsWith("id:")?k.slice(3):""; const r=id&&DSD.find(x=>String(x.id)===id); return id?`card #${id}`+(r&&r.blitz?` (${r.blitz})`:""):k; };
function withExtras(s,key){
  s.extrasKey=key;
  s.base={wideLines:!!s.wideLines,wideOff:s.wideOff,cat:s.cat,idText:s.idText,series:s.series,colA:s.colA,colB:s.colB,note:s.note,spaces:s.spaces.map(r=>[...r]),depths:s.depths.map(r=>[...r])};
  const x=EXTRAS[key]; if(!x) return s;
  if(x.title!=null) s.idText=String(x.title);
  if(CAT_NAMES[x.cat]) s.cat=x.cat;
  if(x.wide===false) s.wideLines=false;   // widen lines: "0.085" = on with that side-line distance (in), false = off
  else if(x.wide!=null&&isFinite(parseFloat(x.wide))){ s.wideLines=true; s.wideOff=String(x.wide); }
  if(Array.isArray(x.series)) s.series=seriesText(x.series);
  if(x.colA!=null) s.colA=x.colA;
  if(x.colB!=null) s.colB=x.colB;
  if(x.note!=null) s.note=(Array.isArray(x.note)?x.note:noteLines(x.note)).join("\n");
  LABEL_FIELDS.forEach(([k,f])=>{ const m=x[f]; if(m) s[k]=s[k].map(r=>[m[r[0]]??r[0],...r.slice(1)]); });
  return s;
}
// ---- Finder categories ----
// HPC_Card_Data.js tags vehicle cards with cat (auto, moto, marine, truck); untagged cards are locks. A card's category can
// be overridden in HPC_Card_Extras.js ("cat"). The finder shows Locks, Vehicles or All; the choice is kept in the browser.
const CAT_NAMES={lock:"Lock",auto:"Automotive",moto:"Motorcycle / powersport",marine:"Marine",truck:"Truck / RV"};
const FIND_FILTERS={lock:"Locks",vehicle:"Vehicles",all:"All cards"};
let findFilter="lock"; try{ const v=localStorage.getItem("hpcFindFilter"); if(FIND_FILTERS[v]) findFilter=v; }catch(e){}
function setFindFilter(v){ if(!FIND_FILTERS[v]) return; findFilter=v; try{localStorage.setItem("hpcFindFilter",v);}catch(e){} }
// Retired cards (v1.46) stay in the database and can still be drawn by key (old print lists, designs), but the finder,
// its counts and browsing leave them out. The Card Editor lists every card.
const catOK=it=>!it.retired&&(findFilter==="all"||(findFilter==="lock"?it.cat==="lock":it.cat!=="lock"));
const catCount=f=>FIND_ITEMS.filter(it=>!it.retired&&(f==="all"||(f==="lock"?it.cat==="lock":it.cat!=="lock"))).length;
// Finder list helpers shared by the pages: the filter's name and how many matches it hides, and a vehicle badge.
function findScopeText(q){ const n=findSearch(q).length, f=findFilter; if(f==="all") return "";
  const was=findFilter; findFilter="all"; const all=findSearch(q).length; findFilter=was;
  return ` in ${FIND_FILTERS[f]}`+(all>n?` · ${all-n} more in ${f==="lock"?"Vehicles":"Locks"}`:""); }
const catBadge=it=>it.cat&&it.cat!=="lock"?`<span class="badge veh">${esc(CAT_NAMES[it.cat])}</span>`:"";
// A finder item's card state, with its extras.
const itemState=it=>withExtras(dsdState(it.r),it.key);
// <option>s for a Locks / Vehicles / All select, with counts.
const findFilterOptions=()=>Object.entries(FIND_FILTERS).map(([k,v])=>`<option value="${k}"${k===findFilter?" selected":""}>${v} (${catCount(k)})</option>`).join("");
const FIND_ITEMS=DSD.map(r=>({kind:"card",r,dataCat:CAT_NAMES[r.category]?r.category:"lock",key:"id:"+r.id,id:String(r.id),dsd:r.dsd||"",
  blitz:r.blitz||"",ilco:r.ilco||"",title:r.title||"",cutter:r.cutter||"",jaw:r.jaw||"",stop:STOP_TXT[r.stop]||"",status:r.status||"",retired:r.status==="retired",bad:"",
  vals:[...r.spaces,...r.depths],
  extra:[r.maker,...(r.aliases||[]),r.series,r.blanks,r.models,r.ilco?"ILCO "+r.ilco:"",r.status==="needs review"?"NEEDS REVIEW "+(r.flags||[]).join(" "):r.status].filter(Boolean).join(" · ")}));
// The finder list's numbers: "#34 · DSD 40".
const itemNo=(it,words)=>`<span class="gc">#${hl(it.id,words)}</span>`+(it.dsd?` · DSD ${hl(it.dsd.split(",")[0],words)}${it.dsd.includes(",")?"+":""}`:"")+(it.status==="needs review"?` <span class="badge rev" title="Needs review">review</span>`:"");
// Series lists and labels from the extras file are searchable too (so a key blank like "SC1" finds its cards).
function setHay(it){ const x=EXTRAS[it.key]||{};
  it.cat=CAT_NAMES[x.cat]?x.cat:(it.dataCat||"lock");
  it.xser=(x.series||[]).map(r=>r.filter(Boolean).join(" ")).join(" · ");
  it.hay=[`#${it.id}`,`CARD ${it.id}`,...it.dsd.split(/\s*,\s*/).filter(Boolean).map(d=>`DSD ${d} #${d}`),it.blitz,it.title,it.cutter,`JAW ${it.jaw}`,it.stop,
  it.extra||"",...it.vals.map(v=>v[1]),
  it.cat==="lock"?"":"VEHICLE "+CAT_NAMES[it.cat],it.xser,x.title||"",x.colA||"",x.colB||"",...(Array.isArray(x.note)?x.note:[]),...LABEL_FIELDS.flatMap(([,f])=>Object.values(x[f]||{}))].join(" ").toUpperCase();
  it.words=it.hay.split(/[\s,\/()&+|·-]+/).filter(Boolean); }
FIND_ITEMS.forEach(setHay);
// Words of 1-2 characters must start a word (so "B" or "6" doesn't match inside everything); longer words match anywhere.
const wordHit=(it,w)=>w.length<=2 ? it.words.some(x=>x.startsWith(w)||x==="#"+w) : it.hay.includes(w);
function findSearch(q){
  const words=q.toUpperCase().split(/\s+/).filter(Boolean);
  const hits=FIND_ITEMS.filter(it=>catOK(it)&&words.every(w=>wordHit(it,w))), phrase=words.join(" ");
  const one=words.length===1?words[0].replace(/^#/,""):null, num=it=>+it.id||0;
  const list=t=>String(t||"").toUpperCase().split(/\s*,\s*/);
  const score=it=>(one&&it.id===one?120:0)+(one&&list(it.dsd).includes(one)?100:0)+(one&&list(it.blitz).includes(one)?80:0)+(one&&list(it.ilco).includes(one)?70:0)+(one&&it.blitz.toUpperCase().startsWith(one)?20:0)
    +(words.length&&it.title.toUpperCase().includes(phrase)?10:0)+(words.length>1&&it.hay.includes(phrase)?8:0)
    +words.filter(w=>it.title.toUpperCase().split(/[\s,\/()&+-]+/).includes(w)).length*2-(it.bad?3:0);
  return hits.map(it=>[score(it),it]).sort((a,b)=>b[0]-a[0]||num(a[1])-num(b[1])).map(x=>x[1]);
}
function hl(text,words){ let s=esc(text); words.forEach(w=>{ if(w.length<1) return; const re=new RegExp("("+w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&").replace(/&/g,"&amp;")+")","ig"); s=s.replace(re,"<mark>$1</mark>"); }); return s; }
