import React from 'react';
import {AbsoluteFill, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Backdrop, Chip, Cube3D, Emph, fitSize, rand} from '../components';
import type {TplProps} from '../types';

/** Closing scene: spinning brand cube, result headline, pulsing CTA pill, handle + confetti. */
export const ResultCTA: React.FC<TplProps> = ({scene, colors, brand, u, width, height}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const wide = width > height * 1.2;
  const short = !wide && height < width * 1.3; // square
  const headSize = fitSize(scene.headline, 108, 62, 2, 900);
  const cubeIn = spring({frame, fps, config: {damping: 13, mass: 0.8}});
  const headIn = spring({frame: frame - 10, fps, config: {damping: 15, mass: 0.8}});
  const subIn = spring({frame: frame - 20, fps, config: {damping: 16}});
  const ctaIn = spring({frame: frame - 30, fps, config: {damping: 10, mass: 0.6, stiffness: 150}});
  const pulse = 1 + Math.sin(frame / 5.5) * 0.028;
  const confetti = Array.from({length: 22}).map((_, i) => {
    const x = rand(i + 1) * width;
    const speed = 1.6 + rand(i + 7) * 2.6;
    const y = height + 80 * u - ((frame * speed + rand(i + 19) * (height + 200 * u)) % (height + 220 * u));
    const size = (8 + rand(i + 31) * 12) * u;
    const c = [colors.primary, colors.secondary, colors.accent, '#ffffff'][i % 4];
    return {x: x + Math.sin((frame + i * 23) / 18) * 18 * u, y, size, c, round: i % 3 !== 0, rot: (frame * (2 + rand(i + 5) * 4) + i * 40) % 360};
  });

  return (
    <AbsoluteFill style={{fontFamily: 'Tajawal, sans-serif', color: '#fff', direction: 'rtl', overflow: 'hidden'}}>
      <Backdrop colors={colors} styleName={scene.style} variant="grid" />

      {/* confetti behind content */}
      {confetti.map((p, i) => (
        <div key={i} style={{position: 'absolute', left: p.x, top: p.y, width: p.size, height: p.round ? p.size : p.size * 0.45, borderRadius: p.round ? '50%' : 3 * u, background: p.c, opacity: 0.75, transform: `rotate(${p.rot}deg)`, boxShadow: p.round ? `0 0 ${10 * u}px ${p.c}` : 'none'}} />
      ))}

      <div style={{position: 'absolute', top: (short ? 120 : 420) * u, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: `0 ${60 * u}px`}}>
        <div style={{opacity: Math.min(1, cubeIn * 1.3), transform: `translateY(${(1 - cubeIn) * -60 * u}px)`}}>
          <Cube3D colors={colors} size={300 * u} rotateY={-160 + frame * 2.6} rotateX={-16 + Math.sin(frame / 24) * 6} float={Math.sin(frame / 22) * 10 * u} />
        </div>
        <div style={{marginTop: (short ? 14 : 28) * u}}>
          <Chip text={scene.badge} colors={colors} u={u} delay={6} />
        </div>
        <h1
          style={{
            margin: `${(short ? 18 : 30) * u}px 0 0`,
            fontSize: headSize * u,
            fontWeight: 900,
            lineHeight: 1.16,
            textShadow: `0 ${10 * u}px ${40 * u}px rgba(0,0,0,.65)`,
            opacity: Math.min(1, headIn * 1.3),
            transform: `translateY(${(1 - headIn) * 90 * u}px) scale(${0.92 + 0.08 * headIn})`,
          }}
        >
          <Emph text={scene.headline} colors={colors} />
        </h1>
        {scene.subtext ? (
          <p style={{margin: `${28 * u}px auto 0`, maxWidth: 860 * u, fontSize: 44 * u, fontWeight: 400, lineHeight: 1.5, color: '#CBD5E1', opacity: Math.min(1, subIn), transform: `translateY(${(1 - subIn) * 40 * u}px)`}}>{scene.subtext}</p>
        ) : null}

        {/* CTA pill */}
        <div
          style={{
            marginTop: (short ? 34 : 58) * u,
            opacity: Math.min(1, ctaIn * 1.3),
            transform: `scale(${(0.6 + 0.4 * ctaIn) * pulse})`,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 22 * u,
              padding: `${36 * u}px ${74 * u}px`,
              borderRadius: 999,
              background: `linear-gradient(120deg, ${colors.primary}, ${colors.secondary} 48%, ${colors.accent})`,
              color: '#060913',
              fontWeight: 900,
              fontSize: 56 * u,
              lineHeight: 1,
              boxShadow: `0 ${24 * u}px ${70 * u}px ${colors.secondary}88, 0 0 0 ${8 * u}px rgba(255,255,255,.10)`,
            }}
          >
            <span>{scene.cta || 'جرّب حرّك دكا'}</span>
            <svg width={58 * u} height={46 * u} viewBox="0 0 24 24" fill="none" stroke="#060913" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" style={{transform: `translateX(${Math.sin(frame / 7) * -10 * u}px)`}}>
              <path d="M20 12H4M10 6l-6 6 6 6" />
            </svg>
          </div>
        </div>

        <div style={{marginTop: (short ? 26 : 46) * u, display: 'flex', alignItems: 'center', gap: 16 * u, opacity: Math.min(1, Math.max(0, (frame - 40) / 16))}}>
          <span style={{width: 50 * u, height: 50 * u, borderRadius: 14 * u, background: `linear-gradient(135deg, ${colors.primary}, ${colors.secondary} 50%, ${colors.accent})`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Cairo, monospace', fontWeight: 900, fontSize: 20 * u, color: '#fff', direction: 'ltr'}}>&lt;/&gt;</span>
          <span style={{fontSize: 36 * u, fontWeight: 900}}>{brand.name}</span>
          <span style={{fontFamily: 'Cairo, monospace', fontSize: 30 * u, color: '#94A3B8', direction: 'ltr'}}>{brand.handle}</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
