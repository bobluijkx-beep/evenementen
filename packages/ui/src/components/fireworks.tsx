"use client";

import { useEffect, useRef } from "react";

/** Rustig vuurwerk als achtergrond voor het thema "Oud en nieuw": af en toe een pluim in goud,
 * champagne, wit en zachte kleuren, achter alle content (position: fixed, z-0, net als
 * Starfield). Canvas i.p.v. CSS: honderden losse vonkjes met zwaartekracht en uitdoven zijn met
 * CSS niet te doen. Bewust zuinig: hooguit één pluim per ~2 seconden, pauzeert als het tabblad
 * niet zichtbaar is, en staat stil bij "beweging beperken" (prefers-reduced-motion). Pas na het
 * laden in de browser actief, dus geen verschil tussen server- en clientrender. */

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const COLORS = ["#f5c542", "#ffe08a", "#fff6d5", "#ffffff", "#f9a8d4", "#93c5fd", "#fbbf24"];

export function Fireworks() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let width = 0;
    let height = 0;
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const sparks: Spark[] = [];
    let nextBurst = performance.now() + 600;
    let last = performance.now();
    let frame = 0;

    const burst = () => {
      const x = width * (0.1 + Math.random() * 0.8);
      const y = height * (0.08 + Math.random() * 0.35);
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      const second = Math.random() < 0.35 ? COLORS[Math.floor(Math.random() * COLORS.length)] : color;
      const count = 46 + Math.floor(Math.random() * 24);
      const speed = 2.4 + Math.random() * 1.8;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.15;
        const v = speed * (0.55 + Math.random() * 0.45);
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * v,
          vy: Math.sin(angle) * v,
          life: 0,
          maxLife: 70 + Math.random() * 40,
          color: i % 3 === 0 ? second : color,
          size: 1.1 + Math.random() * 1.2,
        });
      }
    };

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 16.7, 3); // in "frames van 60 fps", begrensd na een pauze
      last = now;
      if (now >= nextBurst) {
        burst();
        nextBurst = now + 1600 + Math.random() * 1800;
      }

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += dt;
        if (s.life >= s.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        s.vx *= Math.pow(0.985, dt);
        s.vy = s.vy * Math.pow(0.985, dt) + 0.022 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const fade = 1 - s.life / s.maxLife;
        ctx.globalAlpha = Math.max(0, fade) * 0.85;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * (0.6 + fade * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      frame = requestAnimationFrame(tick);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      last = performance.now();
      nextBurst = last + 400;
      frame = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      if (document.hidden) cancelAnimationFrame(frame);
      else start();
    };
    document.addEventListener("visibilitychange", onVisibility);
    start();

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 z-0 size-full" />;
}
