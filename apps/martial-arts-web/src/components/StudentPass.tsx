import { useEffect, useState } from "react";
import { savePass } from "../lib/pass-pdf";

export type StudentCard = {
  portrait?:string; cardCode: string; verificationQr: string;
  name: string; studentNumber: string | null; studentStatus: string;
  practiceStart: string | null; schoolName: string | null;
  modalities: { id: string; name: string; graduation: string | null; beltColor?:string|null; practiceStart: string; status: string }[];
};
const cardStatus: Record<string, string> = {
  active: "Ativa", suspended: "Suspensa", inactive: "Inativa", ended: "Encerrada", former: "Encerrada",
};

const date = (value: string) => value.split("-").reverse().join("/");
const status = (value: string) => cardStatus[value] ?? "Indisponível";

const backs = (card: StudentCard) => Math.max(1, Math.ceil(card.modalities.length / 3));
type Artwork = {portrait?:HTMLImageElement; logo: HTMLImageElement; qr: HTMLImageElement };

function drawFace(card: StudentCard, {logo, qr,portrait}: Artwork, side: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 1712;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível");
  ctx.scale(2,2);
  const ivory = "#faf7ef", gold = "#dec291", muted = "#d4d0c9";
  const text = (value:string, x:number, y:number, size:number, max:number, color = ivory, weight = 700) => {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px Jakarta, sans-serif`;
    ctx.fillText(value, x, y, max);
  };
  const rule = (y:number) => {
    ctx.fillStyle = "#ffffff38";
    ctx.fillRect(48,y,760,1);
  };
  const bg = ctx.createLinearGradient(0,0,856,540);
  bg.addColorStop(0,"#292929"); bg.addColorStop(0.7,"#151515"); bg.addColorStop(1,"#33191b");
  ctx.fillStyle = bg;
  ctx.fillRect(0,0,856,540);
  ctx.save();
  ctx.globalAlpha = 0.11;
  ctx.globalCompositeOperation = "screen";
  ctx.drawImage(logo,430,26,506,506);
  ctx.restore();
  ctx.fillStyle = "#be2330";
  ctx.fillRect(0,524,856,16);
  ctx.fillStyle = gold;
  ctx.fillRect(0,524,118,16);
  if (!side) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.drawImage(logo,42,34,104,104);
    ctx.restore();
    text(card.schoolName || "Shen Zhen Tao",162,79,32,634);
    text("CARTEIRINHA DO ALUNO",164,114,18,620,gold);
    rule(162);
    const nameWidth=portrait?555:750;
    if(portrait){
      const side=Math.min(portrait.naturalWidth,portrait.naturalHeight);
      ctx.save();
      ctx.beginPath();ctx.roundRect(641,183,158,158,23);
      ctx.strokeStyle=gold;ctx.lineWidth=3;ctx.stroke();ctx.clip();
      ctx.drawImage(portrait,(portrait.naturalWidth-side)/2,(portrait.naturalHeight-side)/2,side,side,641,183,158,158);
      ctx.restore();
    }
    text("ALUNO",48,219,19,760,gold);
    const words = card.name.trim().split(/\s+/);
    ctx.font = "750 52px Jakarta, sans-serif";
    const split = words.findIndex((_,i) => ctx.measureText(words.slice(0,i+1).join(" ")).width > nameWidth);
    if (split > 0) {
      text(words.slice(0,split).join(" "),48,273,44,nameWidth);
      text(words.slice(split).join(" "),48,326,44,nameWidth);
    } else text(card.name,48,294,52,nameWidth,ivory,750);
    const active = card.modalities.filter(item => item.status === "active").map(item => item.name);
    text("MODALIDADES ATIVAS",48,397,18,750,gold);
    const summary = active.slice(0,3).join("   /   ") + (active.length > 3 ? `   +${active.length-3}` : "");
    text(summary || "Sem modalidade ativa",48,453,33,750,ivory,650);
  } else {
    text(card.name,44,58,30,backs(card) > 1 ? 570 : 765);
    if (backs(card) > 1) text(`VERSO  ${side} / ${backs(card)}`,652,57,18,158,gold);
    const fields = [`Cadastro: ${status(card.studentStatus)}`];
    if (card.studentNumber) fields.push(`ID escolar: ${card.studentNumber}`);
    if (card.practiceStart) fields.push(`Desde ${date(card.practiceStart)}`);
    text(fields.join("   ·   "),44,101,22,765,muted,500);
    rule(129);
    if (!card.modalities.length) text("Nenhuma matrícula registrada.",44,206,24,470,muted);
    card.modalities.slice((side-1)*3,side*3).forEach((item,i) => {
      const y = 144 + i*122;
      text(item.name,44,y+30,27,480);
      text(item.graduation || "Sem graduação registrada",44,y+62,22,480,muted,500);
      text(`${status(item.status)}   ·   Início em ${date(item.practiceStart)}`,44,y+94,20,480,gold,600);
    });
    ctx.fillStyle = "#ffffff30";
    ctx.fillRect(546,155,1,335);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qr,592,169,204,204);
    text("VALIDAR NO SITE",592,414,18,204,gold);
    text(card.cardCode.slice(0,4) + " " + card.cardCode.slice(4),592,463,30,204);
  }
  return canvas;
}

export function StudentPass({card}:{card:StudentCard}) {
  const [art,setArt] = useState<Artwork | null>(null);
  const [side,setSide] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const sides = 1 + backs(card);
  useEffect(() => {
    const image = new Image();
    image.src = "/branding/shen-zhen-tao-symbol-dark.webp";
    const qr = new Image();
    qr.src = card.verificationQr;
    let current = true;
    const portrait=card.portrait?new Image():undefined;
    if(portrait)portrait.src=card.portrait!;
    setArt(null);
    Promise.all([portrait?.decode(),image.decode(), qr.decode(), document.fonts.load("700 32px Jakarta")])
      .then(() => { if (current) setArt({logo:image, qr,portrait}); })
      .catch(() => { if (current) setError("Não foi possível montar a carteirinha. Atualize a página."); });
    return () => { current = false; };
  }, [card.verificationQr,card.portrait]);
  async function download() {
    if (!art) return;
    setBusy(true);
    setError("");
    try { await savePass(Array.from({length:sides},(_,i) => drawFace(card,art,i))); }
    catch { setError("Não foi possível gerar o PDF. Tente novamente."); }
    finally { setBusy(false); }
  }
  return <div className="student-pass">
    <section className="pass-preview" aria-label="Prévia da carteirinha">
      <div className="pass-face" role="img" aria-label={side ? "Verso com matrículas e QR Code de validação" : "Frente com nome e modalidades ativas"}
        ref={node => { if(node)node.replaceChildren(...(art?[drawFace(card,art,side)]:[])); }}/>
      <div className="pass-actions">
        <button type="button" onClick={() => setSide((side+1)%sides)}>
          {side === sides-1 ? "Ver frente" : side ? "Próximo verso" : "Ver verso"} ↻
        </button>
        <button type="button" className="button" disabled={!art || busy} onClick={download}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>
          {busy ? "Gerando…" : "Gerar PDF"}
        </button>
      </div>
      <p>Para imprimir em tamanho real, use escala de 100% (85,60 × 53,98 mm).</p>
      {error && <p role="alert">{error}</p>}
    </section>
    <section className="portal-card pass-data">
      <span className="eyebrow">{card.schoolName || "Dados escolares"}</span>
      <h2>{card.name}</h2>
      <p>Cadastro escolar · {status(card.studentStatus)}</p>
      {card.studentNumber && <p>Identificação escolar · {card.studentNumber}</p>}
      {card.practiceStart && <p>Início da prática · {date(card.practiceStart)}</p>}
      <div className="pass-verify">
        <a href={`/carteirinha/#${card.cardCode}`} target="_blank" rel="noopener noreferrer">Validar carteirinha ↗</a>
        {side > 0 && <><span>Código de validação</span><strong>{card.cardCode}</strong></>}
      </div>
      <h3>Modalidades</h3>
      {card.modalities.length ? <ul>{card.modalities.map(item => <li key={item.id}>
        <div><strong>{item.name}</strong><span>{status(item.status)}</span></div>
        {item.graduation && <p>{item.beltColor&&/^#[a-f0-9]{6}$/i.test(item.beltColor)&&<i className="study-belt" style={{backgroundColor:item.beltColor}}/>}Graduação · {item.graduation}</p>}
        <p>Início · {date(item.practiceStart)}</p>
      </li>)}</ul> : <p>Nenhuma matrícula registrada.</p>}
      <a href="/portal/">Trocar aluno →</a>
    </section>
  </div>;
}
