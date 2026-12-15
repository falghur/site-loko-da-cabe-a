import { useEffect, useRef, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import Fade from "embla-carousel-fade";
import { useAnimate } from "motion/react";
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

interface Slide {
  href: string;
  title: string;
  model: string;
  brand: string;
  category: string;
  version?: string | null;
  status: string;
  specs: { label: string; value?: string }[];
  price?: string;
  image?: string | null;
  medium?: string;
  widths?: number[];
  thumb?: string | null;
  alt?: string;
  whatsapp?: string | null;
  interest: boolean;
}

export default function VehicleCarousel({ slides }: { slides: Slide[] }) {
  const multiple = slides.length > 1;
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  const root = useRef<HTMLElement>(null);
  const [viewport, api] = useEmblaCarousel({ loop: multiple, duration: reduced ? 0 : 20 }, [Fade()]);
  const [index, select] = useState(0);
  const [paused, pause] = useState(false);
  const [visible, show] = useState(false);
  const [active, activate] = useState(false);
  const [hover, hoverOver] = useState(false);
  const [focus, focusWithin] = useState(false);
  const [dragging, drag] = useState(false);
  const running = multiple && visible && active && !paused && !hover && !focus && !dragging && !reduced;
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => show(entry.isIntersecting));
    observer.observe(root.current!);
    const update = () => activate(!document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  useEffect(() => {
    if (!api) return;
    const sync = () => select(api.selectedScrollSnap());
    const start = () => drag(true);
    const end = () => drag(false);
    api.on("select", sync).on("pointerDown", start).on("pointerUp", end);
    return () => { api.off("select", sync).off("pointerDown", start).off("pointerUp", end); };
  }, [api]);
  useEffect(() => {
    if (!api || !running) return;
    const timer = window.setTimeout(() => api.scrollNext(), 6000);
    return () => window.clearTimeout(timer);
  }, [api, running, index]);
  const [info, animate] = useAnimate<HTMLDivElement>();
  useEffect(() => {
    if (!reduced && api) {
      const duration = parseFloat(getComputedStyle(info.current).getPropertyValue("--slow")) / 1000;
      animate(info.current, { opacity: [.6, 1], x: [-6, 0] }, { duration });
    }
  }, [api, index, reduced, info, animate]);
  const item = slides[index];
  const details = item.href;
  useEffect(() => {
    const strip = root.current?.querySelector(".show-controls > div");
    const button = strip?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!strip || !button) return;
    const offset = button.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    if (strip.scrollWidth > strip.clientWidth) {
      strip.scrollBy({ left: offset - (strip.clientWidth - button.offsetWidth) / 2, behavior: reduced ? "instant" : "smooth" });
    }
  }, [index, reduced]);
  return <section id="inicio" ref={root} className="market-wrap showroom" aria-label="Veículos em destaque"
    onPointerEnter={e => hoverOver(e.pointerType === "mouse")} onPointerLeave={() => hoverOver(false)}
    onFocus={() => focusWithin(true)} onBlur={e => focusWithin(e.currentTarget.contains(e.relatedTarget))}
    onKeyDown={e => {
      if (e.key === "ArrowLeft") api?.scrollPrev();
      if (e.key === "ArrowRight") api?.scrollNext();
    }}>
    <div aria-live={running ? "off" : "polite"}>
      <div ref={info}>
        <small>{item.brand} · {item.category}</small>
        <h1>{item.model}</h1>
        <p>{item.version}</p>
        <div className="show-price"><strong>{item.price}</strong><span>{item.status}</span></div>
        <dl>{item.specs.map(s => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
      </div>
      <div className="show-actions">
        <a href={details}>Ver detalhes <ArrowRight size={18}/></a>
        {item.interest && <a href={details + "#interesse"}>Tenho interesse</a>}
        {item.whatsapp && <a href={item.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
      </div>
    </div>
    <div>
      <div ref={viewport} className="show-viewport">
        <div>{slides.map((s,i) => <figure key={s.href} aria-hidden={i !== index}>
          {s.image ? <img src={s.image} alt={s.alt || s.title} loading={i ? "lazy" : "eager"} fetchPriority={i ? "low" : "high"}
            srcSet={s.medium && s.widths && s.widths[0] < s.widths[1]
              ? `${s.medium} ${s.widths[0]}w, ${s.image} ${s.widths[1]}w` : undefined}
            sizes="(max-width: 800px) 100vw, 55vw"
            onError={e => { e.currentTarget.hidden = true; }} /> : null}
          <span>Foto indisponível</span>
        </figure>)}</div>
      </div>
      {multiple && <div className="show-controls">
        <span>{index+1}/{slides.length}</span>
        <button disabled={!api} aria-label="Anterior" onClick={() => api?.scrollPrev()}><ChevronLeft/></button>
        <div>{slides.map((s,i) => <button disabled={!api} key={s.href} aria-label={s.title} aria-pressed={i === index}
          onClick={() => api?.scrollTo(i)}>{s.thumb ? <img src={s.thumb} alt="" loading="lazy"/> : i+1}</button>)}</div>
        <button disabled={!api} aria-label="Próximo" onClick={() => api?.scrollNext()}><ChevronRight/></button>
        {!reduced && <button disabled={!api} aria-label={paused ? "Reproduzir" : "Pausar"} onClick={() => pause(!paused)}>
          {paused ? <Play/> : <Pause/>}</button>}
      </div>}
    </div>
  </section>;
}
