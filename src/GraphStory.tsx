import { useEffect, useRef, useState } from "react";
import cytoscape from "cytoscape";

//! A TEORIA, DESENHADA: um canvas full-width, top-down, revelado pelo scroll.
//! Não é screenshot — é o cytoscape de verdade, o mesmo que o my-graph usa.
//! Quatro passos: a empresa → os três processos → os sub-processos → o seu jeito.
//!
//! O parallax é uma variável só: `--p` (0→1) escrita no scroll, e o CSS move o
//! canvas e a legenda em RITMOS DIFERENTES. Duas velocidades é o que faz um
//! parallax; um `position: sticky` sozinho é só um sticky.

type Proc = { id: string; label: string; level: number; parent?: string; custom?: boolean };

const NODES: Proc[] = [
  { id: "company", label: "sua empresa", level: 0 },
  { id: "vender", label: "vender o que entrega", level: 1, parent: "company" },
  { id: "entregar", label: "entregar o que vendeu", level: 1, parent: "company" },
  { id: "amar", label: "ser amado pelo que entregou", level: 1, parent: "company" },
  { id: "descoberta", label: "descoberta", level: 2, parent: "vender" },
  { id: "proposta", label: "proposta", level: 2, parent: "vender" },
  { id: "fechamento", label: "fechamento", level: 2, parent: "vender" },
  { id: "onboarding", label: "onboarding", level: 2, parent: "entregar" },
  { id: "producao", label: "produção", level: 2, parent: "entregar" },
  { id: "aceite", label: "aceite", level: 2, parent: "entregar" },
  { id: "suporte", label: "suporte", level: 2, parent: "amar" },
  { id: "sucesso", label: "sucesso do cliente", level: 2, parent: "amar" },
  { id: "comunidade", label: "comunidade", level: 2, parent: "amar" },
  { id: "seu-jeito", label: "o seu jeito", level: 3, parent: "proposta", custom: true },
  { id: "seu-ritual", label: "o seu ritual", level: 3, parent: "producao", custom: true },
  { id: "seu-cuidado", label: "o seu cuidado", level: 3, parent: "sucesso", custom: true },
];

const STEPS = [
  {
    kicker: "PASSO 1",
    title: "Toda empresa cabe numa bolinha.",
    copy: "É aqui que a conversa começa. Uma empresa, uma tela, zero desculpa pra não enxergar.",
  },
  {
    kicker: "PASSO 2",
    title: "Toda empresa depende de três processos.",
    copy: "Vender o que entrega. Entregar o que vendeu. Ser amado pelo que entregou. O resto é variação.",
  },
  {
    kicker: "PASSO 3",
    title: "Aí começa o jogo.",
    copy: "Cada um dos três depende de outros processos pra acontecer. E cada empresa tem os seus.",
  },
  {
    kicker: "PASSO 4",
    title: "O seu jeito é o produto.",
    copy: "O my-company já vem com uma série de processos prontos pra configurar — e deixa você criar o seu jeito de fazer e adaptar.",
  },
];

function readCss(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Read at call time, never at module load: the palette changes with the theme
 *  switch, and a canvas cannot resolve `var(--primary)` on its own. */
function themeStyle(): cytoscape.StylesheetJson {
  return [
    {
      selector: "node",
      style: {
        label: "data(label)",
        "text-valign": "bottom",
        "text-margin-y": 10,
        color: readCss("--text"),
        "font-size": 15,
        "font-weight": 700,
        "font-family": "Inter, ui-sans-serif, sans-serif",
        "text-wrap": "wrap",
        "text-max-width": "140px",
      },
    },
    {
      // As duas primeiras camadas escrevem DENTRO da bolinha: rótulo pendurado
      // embaixo cruzava as arestas, e o texto escuro do nó ciano sumia no fundo.
      selector: "node[level = 0]",
      style: {
        width: 148,
        height: 148,
        "background-color": readCss("--primary"),
        color: readCss("--bg-deep"),
        "font-size": 17,
        "text-valign": "center",
        "text-margin-y": 0,
        "text-max-width": "112px",
        "border-width": 2,
        "border-color": readCss("--primary-2"),
      },
    },
    {
      selector: "node[level = 1]",
      style: {
        width: 118,
        height: 118,
        "background-color": readCss("--cyan"),
        color: readCss("--bg-deep"),
        "font-size": 12,
        "text-valign": "center",
        "text-margin-y": 0,
        "text-max-width": "88px",
      },
    },
    {
      selector: "node[level >= 2]",
      style: {
        width: 58,
        height: 58,
        "background-color": readCss("--surface-2"),
        "border-width": 1.5,
        "border-color": readCss("--line-strong"),
        color: readCss("--muted"),
        "font-size": 12,
      },
    },
    {
      // `[custom]` alone matches every node — `false` IS a defined field in
      // cytoscape. The comparison is the whole point.
      selector: "node[custom = 1]",
      style: {
        "background-color": readCss("--bg-deep"),
        "border-width": 2,
        "border-style": "dashed",
        "border-color": readCss("--cyan"),
        color: readCss("--cyan"),
      },
    },
    {
      selector: "edge",
      style: {
        width: 1.5,
        "line-color": readCss("--line-strong"),
        "curve-style": "bezier",
        "target-arrow-shape": "triangle",
        "target-arrow-color": readCss("--line-strong"),
        "arrow-scale": 0.9,
      },
    },
  ];
}

/** Quanto de rolagem cada passo ocupa, e a janela útil que sobra: a dobra é
 *  `sticky`, então o progresso corre por `offsetHeight - innerHeight`. */
const STEP_VH = 110;
const SPAN_VH = STEPS.length * STEP_VH - 100;

export function GraphStory({ theme }: { theme: string }) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<cytoscape.Core | null>(null);
  const stepRef = useRef(-1);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cy = cytoscape({
      container: canvasRef.current,
      elements: [],
      userZoomingEnabled: false,
      userPanningEnabled: false,
      boxSelectionEnabled: false,
      autoungrabify: true,
      style: themeStyle(),
    });
    cyRef.current = cy;

    const reveal = (next: number) => {
      let added = false;
      for (const n of NODES) {
        if (n.level <= next && cy.getElementById(n.id).length === 0) {
          const ele = cy.add({
            data: { id: n.id, label: n.label, level: n.level, custom: n.custom ? 1 : 0 },
          });
          if (!reduced) {
            ele.style("opacity", 0);
            ele.animate({ style: { opacity: 1 } }, { duration: 500 });
          }
          added = true;
        }
      }
      for (const n of NODES) {
        const eid = `${n.parent}->${n.id}`;
        if (
          n.parent &&
          n.level <= next &&
          cy.getElementById(eid).length === 0 &&
          cy.getElementById(n.parent).length > 0
        ) {
          cy.add({ data: { id: eid, source: n.parent, target: n.id } });
          added = true;
        }
      }
      if (added) {
        cy.layout({
          name: "breadthfirst",
          directed: true,
          spacingFactor: 1.25,
          padding: 60,
          animate: !reduced,
          animationDuration: 600,
          // `fit` do layout mede o container ANTES do sticky assentar; refazer o
          // enquadramento depois é o que impede a primeira bolinha de nascer
          // cortada pelo topo.
          stop: () => cy.animate({ fit: { eles: cy.elements(), padding: 70 } }, { duration: reduced ? 0 : 400 }),
        }).run();
      }
    };

    const onScroll = () => {
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = el.offsetHeight - innerHeight;
      const progress = Math.min(1, Math.max(0, -rect.top / total));
      el.style.setProperty("--p", String(progress));
      const next = Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length));
      if (next !== stepRef.current) {
        stepRef.current = next;
        setStep(next);
        reveal(next);
      }
    };

    const onResize = () => {
      cy.resize();
      cy.fit(cy.elements(), 70);
    };

    cy.resize();
    reveal(0);
    stepRef.current = 0;
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onResize);
    onScroll();
    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onResize);
      cy.destroy();
    };
  }, []);

  // The palette is read from the document, and this child's effect runs BEFORE
  // the parent writes `data-theme` — one frame later it is already there.
  useEffect(() => {
    const id = requestAnimationFrame(() => cyRef.current?.style(themeStyle()).update());
    return () => cancelAnimationFrame(id);
  }, [theme]);

  const s = STEPS[step];

  return (
    <div className="story" ref={sectionRef} style={{ height: `${STEPS.length * STEP_VH}vh` }}>
      {/* Marcadores de dobra: sem eles o `j` pularia a demonstração inteira.
          A altura vem da MESMA fórmula que o scroll usa pra escolher o passo —
          espaçar "de 110vh em 110vh" parece equivalente e não é: o passo é medido
          contra `offsetHeight - innerHeight`, e as duas contas divergem perto do
          fim, pulando um passo inteiro. */}
      {STEPS.map((_, i) => (
        <span
          key={i}
          data-fold
          aria-hidden="true"
          className="fold-stop"
          style={{ top: `${SPAN_VH * ((i + 0.5) / STEPS.length)}vh` }}
        />
      ))}
      <div className="story-sticky">
        <div className="story-canvas" ref={canvasRef} />
        <div className="story-caption" aria-live="polite">
          <div key={step} className="story-caption-inner">
            <span className="card-number">{s.kicker}</span>
            <h3>{s.title}</h3>
            <p>{s.copy}</p>
          </div>
          <div className="story-dots">
            {STEPS.map((_, i) => (
              <span key={i} className={i === step ? "active" : ""} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
