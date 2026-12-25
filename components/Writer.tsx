"use client";

import { useEffect, useRef, useState } from "react";
import { Glass, brushFor } from "@/lib/glass";
import { MAX_CODE_LENGTH, VIEWS, encodeLetter, type View } from "@/lib/letter";

export default function Writer() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const glass = useRef<Glass | null>(null);
  const drawing = useRef<number | null>(null);
  const linkBox = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<View>("dusk");
  const [count, setCount] = useState(0);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [canShare, setCanShare] = useState(false);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setCanShare(typeof navigator.share === "function");
    try {
      const g = new Glass(canvas.current!, "dusk", true);
      glass.current = g;
      return () => g.destroy();
    } catch {
      setBroken(true);
    }
  }, []);

  const code = () => {
    const g = glass.current!;
    return encodeLetter(g.letter, brushFor(g.w, g.h), { w: g.w, h: g.h }, view);
  };

  const down = (e: React.PointerEvent) => {
    const g = glass.current;
    if (!g || link || drawing.current !== null || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = e.pointerId;
    g.begin({ x: e.clientX, y: e.clientY }, brushFor(g.w, g.h));
    setCount(g.letter.length);
    setNote("");
  };
  const move = (e: React.PointerEvent) => {
    if (drawing.current !== e.pointerId) return;
    const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const p of all.length ? all : [e.nativeEvent]) glass.current?.extend({ x: p.clientX, y: p.clientY });
  };
  const up = (e: React.PointerEvent) => {
    const g = glass.current;
    if (!g || drawing.current !== e.pointerId) return;
    drawing.current = null;
    g.end();
    if (code().length > MAX_CODE_LENGTH) {
      g.undo();
      setNote("창문이 가득 찼어요. 여기까지 보내거나 조금 지워주세요.");
    }
    setCount(g.letter.length);
  };

  const undo = () => {
    glass.current?.undo();
    setCount(glass.current?.letter.length ?? 0);
    setNote("");
  };
  const wipe = () => {
    glass.current?.wipeAll();
    setCount(0);
    setNote("");
  };
  const pick = (v: View) => {
    setView(v);
    glass.current?.setView(v);
  };

  const send = () => {
    const g = glass.current;
    if (!g || !g.letter.length) return;
    setLink(`${location.origin}/w#${code()}`);
    setNote("");
    g.mode = "clear";
  };
  const back = () => {
    setLink("");
    setNote("");
    if (glass.current) glass.current.mode = "full";
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setNote("복사했어요. 이제 붙여넣어 보내세요.");
    } catch {
      linkBox.current?.select();
      setNote("링크를 길게 눌러 직접 복사해주세요.");
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title: "입김 편지", text: "창문에 편지를 남겼어. 입김을 불어봐.", url: link });
    } catch (e) {
      if ((e as Error).name !== "AbortError") void copy();
    }
  };

  return (
    <main className={link ? "stage clear" : "stage fogged"} data-view={view}>
      <canvas
        ref={canvas}
        className="glass writable"
        role="img"
        aria-label="김 서린 창문. 손가락이나 마우스로 글씨를 쓸 수 있어요."
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />

      <header className="top">
        <h1 className="mark">입김 편지</h1>
        {!link && (
          <div className="views" role="radiogroup" aria-label="창밖 풍경">
            {VIEWS.map((v) => (
              <button key={v.id} role="radio" aria-checked={view === v.id} onClick={() => pick(v.id)}>
                {v.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {broken ? (
        <p className="hint">이 브라우저에서는 창문을 그릴 수 없어요. 다른 브라우저로 열어주세요.</p>
      ) : (
        !link && (
          <p className="hint" data-hidden={count > 0}>
            창문에 손가락으로
            <br />
            편지를 써보세요
          </p>
        )
      )}

      {link ? (
        <section className="sent" aria-labelledby="sent-title">
          <h2 id="sent-title">글씨가 숨었어요</h2>
          <p>링크를 받은 사람이 입김을 불면 다시 떠올라요.</p>
          <input ref={linkBox} readOnly value={link} aria-label="편지 링크" onFocus={(e) => e.target.select()} />
          <div className="row">
            <button className="solid" onClick={canShare ? share : copy}>
              {canShare ? "링크 보내기" : "링크 복사"}
            </button>
            {canShare && (
              <button className="soft" onClick={copy}>
                복사
              </button>
            )}
          </div>
          <div className="row quiet">
            <a href={link} target="_blank" rel="noreferrer">
              먼저 불어보기
            </a>
            <button onClick={back}>더 쓰기</button>
          </div>
          <p className="note" role="status">{note}</p>
        </section>
      ) : (
        <footer className="tools">
          <p className="note" role="status">{note}</p>
          <div className="row" data-hidden={count === 0} inert={count === 0}>
            <button className="soft" onClick={undo}>되돌리기</button>
            <button className="soft" onClick={wipe}>모두 지우기</button>
            <button className="solid" onClick={send}>다 썼어요</button>
          </div>
        </footer>
      )}
    </main>
  );
}
