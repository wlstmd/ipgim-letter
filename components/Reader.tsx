"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { openBreathMeter, type BreathMeter } from "@/lib/breath";
import { Glass, brushFor } from "@/lib/glass";
import { decodeLetter, placeLetter, type Letter, type View } from "@/lib/letter";

type Phase = "loading" | "broken" | "sealed" | "asking" | "open";

export default function Reader() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const glass = useRef<Glass | null>(null);
  const meter = useRef<BreathMeter | null>(null);
  const alive = useRef(true);
  const hold = useRef<{ x: number; y: number } | null>(null);
  const [letter, setLetter] = useState<Letter | null>(null);
  const [view, setView] = useState<View>("dusk");
  const [phase, setPhase] = useState<Phase>("loading");
  const [mic, setMic] = useState(false);
  const [denied, setDenied] = useState(false);
  const [seen, setSeen] = useState(false);
  const [foggy, setFoggy] = useState(false);

  useEffect(() => {
    alive.current = true;
    const load = () => {
      const l = decodeLetter(location.hash.slice(1));
      setLetter(l);
      if (l) setView(l.view);
      setSeen(false);
      setPhase(l ? "sealed" : "broken");
    };
    load();
    addEventListener("hashchange", load);
    return () => {
      alive.current = false;
      removeEventListener("hashchange", load);
      meter.current?.stop();
      meter.current = null;
    };
  }, []);

  useEffect(() => {
    if (phase === "loading") return;
    let g: Glass;
    try {
      g = new Glass(canvas.current!, letter?.view ?? "night", false);
    } catch {
      setPhase("broken");
      return;
    }
    glass.current = g;
    if (letter) {
      let spot = { x: 0, y: 0, rx: 1, ry: 1 };
      const place = () => {
        const p = placeLetter(letter, g.w, g.h, brushFor(g.w, g.h));
        g.setLetter(p.strokes, p.brush);
        const least = Math.min(g.w, g.h) * 0.36;
        spot = { ...p.center, rx: Math.max(p.half.x * 1.6, least), ry: Math.max(p.half.y * 1.8, least) };
      };
      place();
      g.onResize = place;
      g.breath = (now) => {
        const blown = meter.current?.read(now) ?? 0;
        const h = hold.current;
        if (h && blown < 0.7) return { level: 0.7, ...spot, ...h };
        return { level: blown, ...spot };
      };
      let wet = false;
      g.onFrame = (f) => {
        if (!wet && f > 0.75) {
          wet = true;
          g.weep();
          setFoggy(true);
          setSeen(true);
        } else if (wet && f < 0.12) {
          wet = false;
          g.dry();
          setFoggy(false);
        }
      };
    }
    return () => {
      g.destroy();
      glass.current = null;
    };
    // 편지가 바뀔 때만 창문을 새로 단다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [letter, phase === "loading"]);

  const listen = async () => {
    setPhase("asking");
    setDenied(false);
    try {
      const m = await openBreathMeter();
      if (!alive.current) return m.stop();
      meter.current?.stop();
      meter.current = m;
      setMic(true);
    } catch {
      setMic(false);
      setDenied(true);
    }
    setPhase("open");
  };

  const press = (e: React.PointerEvent) => {
    if (phase !== "open") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    hold.current = { x: e.clientX, y: e.clientY };
  };
  const drag = (e: React.PointerEvent) => {
    if (hold.current) hold.current = { x: e.clientX, y: e.clientY };
  };
  const release = () => {
    hold.current = null;
  };
  const key = (down: boolean) => (e: React.KeyboardEvent) => {
    if (e.key !== " " || phase !== "open") return;
    e.preventDefault();
    const g = glass.current;
    hold.current = down && g ? { x: g.w / 2, y: g.h * 0.46 } : null;
  };

  return (
    <main className="stage clear" data-view={view}>
      <canvas
        ref={canvas}
        className="glass"
        tabIndex={phase === "open" ? 0 : -1}
        role="img"
        aria-label="창문. 입김을 불거나, 누르고 있으면 손글씨가 나타나요. 키보드는 스페이스를 누르고 있으면 돼요."
        onPointerDown={press}
        onPointerMove={drag}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={key(true)}
        onKeyUp={key(false)}
        onBlur={release}
        onContextMenu={(e) => e.preventDefault()}
      />

      {phase === "broken" && (
        <section className="intro">
          <h1>편지를 열 수 없어요</h1>
          <p>
            링크가 중간에 잘렸을 수 있어요.
            <br />
            보낸 사람에게 다시 받아보세요.
          </p>
          <Link className="solid" href="/">새 편지 쓰기</Link>
        </section>
      )}

      {(phase === "sealed" || phase === "asking") && (
        <section className="intro">
          <h1>
            누군가 이 창문에
            <br />
            글씨를 남겼어요
          </h1>
          <p>마이크에 입김을 불면 떠올라요.</p>
          <button className="solid" onClick={listen} disabled={phase === "asking"}>
            {phase === "asking" ? "마이크를 허용해주세요" : "마이크 켜기"}
          </button>
          <button className="plain" onClick={() => setPhase("open")}>마이크 없이 보기</button>
          <small>소리는 저장하거나 보내지 않아요.</small>
        </section>
      )}

      {phase === "open" && (
        <footer className="cue" data-hidden={foggy}>
          <p role="status">
            {mic
              ? seen ? "사라졌어요. 다시 불면 또 보여요." : "마이크 가까이, 후 불어보세요"
              : denied
                ? "마이크를 쓸 수 없어요. 창문을 꾹 누르고 있어 보세요."
                : seen ? "사라졌어요. 다시 누르면 또 보여요." : "창문을 꾹 누르고 있어 보세요"}
          </p>
          <div className="row quiet">
            {mic && !seen && <span>잘 안 되면 창문을 꾹 눌러도 돼요</span>}
            {seen && <Link href="/">나도 편지 쓰기</Link>}
          </div>
        </footer>
      )}
    </main>
  );
}
