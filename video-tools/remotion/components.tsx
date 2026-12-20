import React, {useEffect, useState} from 'react';
import {AbsoluteFill, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig, interpolate, spring} from 'remotion';

export type Colors = {bg: string; primary: string; secondary: string; accent: string};

/** Loads Tajawal + Cairo from public/fonts and blocks the frame until they are ready. */
export const useHarrekFonts = () => {
  const [handle] = useState(() => delayRender('harrek-fonts'));
  useEffect(() => {
    const loads = [
      document.fonts.load('900 80px Tajawal'),
      document.fonts.load('700 80px Tajawal'),
      document.fonts.load('400 80px Tajawal'),
      document.fonts.load('900 80px Cairo'),
      document.fonts.load('700 80px Cairo'),
    ];
    Promise.all(loads)
      .then(() => document.fonts.ready)
      .then(() => continueRender(handle))
      .catch(() => continueRender(handle));
  }, [handle]);
};

export const fontCss = () => `
@font-face { font-family: 'Tajawal'; src: url('${staticFile('fonts/Tajawal-Black.ttf')}'); font-weight: 900; font-display: block; }
@font-face { font-family: 'Tajawal'; src: url('${staticFile('fonts/Tajawal-Bold.ttf')}'); font-weight: 700; font-display: block; }
@font-face { font-family: 'Tajawal'; src: url('${staticFile('fonts/Tajawal-Regular.ttf')}'); font-weight: 400; font-display: block; }
@font-face { font-family: 'Cairo'; src: url('${staticFile('fonts/Cairo.ttf')}'); font-weight: 400 900; font-display: block; }
`;

/** Shared animated background: brand radial glows, grid, drifting blobs, vignette. */
export const Backdrop: React.FC<{colors: Colors; styleName?: string; variant?: 'grid' | 'dots' | 'stripes'}> = ({colors, styleName, variant = 'grid'}) => {
  const frame = useCurrentFrame();
  const {width, height, durationInFrames} = useVideoConfig();
  const u = Math.min(width / 1080, height / 1350);
  const t = frame / Math.max(1, durationInFrames);
  const drift = (amp: number, phase = 0) => Math.sin(t * Math.PI * 2 + phase) * amp * u;
  const pattern =
    variant === 'dots'
      ? `radial-gradient(rgba(255,255,255,.10) ${2 * u}px, transparent ${2.5 * u}px)`
      : variant === 'stripes'
      ? `repeating-linear-gradient(-24deg, rgba(255,255,255,.035) 0 ${2 * u}px, transparent ${2 * u}px ${34 * u}px)`
      : `linear-gradient(rgba(255,255,255,.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.05) 1px, transparent 1px)`;
  const bgSize = variant === 'dots' ? `${44 * u}px ${44 * u}px` : variant === 'stripes' ? 'auto' : `${84 * u}px ${84 * u}px`;
  const sat = styleName === 'cinema' ? 0.92 : 1;
  const contrast = styleName === 'cinema' ? 1.06 : 1;
  return (
    <AbsoluteFill style={{background: colors.bg, overflow: 'hidden', filter: `saturate(${sat}) contrast(${contrast})`}}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(${840 * u}px ${840 * u}px at 10% 8%, ${colors.primary}40, transparent 62%),
            radial-gradient(${900 * u}px ${900 * u}px at 94% 20%, ${colors.accent}2e, transparent 60%),
            radial-gradient(${1040 * u}px ${1040 * u}px at 84% 94%, ${colors.secondary}55, transparent 64%),
            ${colors.bg}`,
        }}
      />
      <AbsoluteFill style={{backgroundImage: pattern, backgroundSize: bgSize, opacity: 0.9, maskImage: 'radial-gradient(circle at 50% 44%, #000 22%, transparent 78%)', WebkitMaskImage: 'radial-gradient(circle at 50% 44%, #000 22%, transparent 78%)'}} />
      <div style={{position: 'absolute', width: 420 * u, height: 420 * u, borderRadius: '50%', background: colors.primary, filter: `blur(${80 * u}px)`, opacity: 0.3, left: -110 * u + drift(90), top: 130 * u + drift(60, 1)}} />
      <div style={{position: 'absolute', width: 460 * u, height: 460 * u, borderRadius: '50%', background: colors.accent, filter: `blur(${90 * u}px)`, opacity: 0.24, right: -150 * u - drift(80, 2), top: 560 * u + drift(70, 0.5)}} />
      <div style={{position: 'absolute', width: 560 * u, height: 560 * u, borderRadius: '50%', background: colors.secondary, filter: `blur(${95 * u}px)`, opacity: 0.42, left: '26%', bottom: -230 * u - drift(50, 1.5)}} />
      <AbsoluteFill style={{background: 'radial-gradient(circle at 50% 45%, transparent 42%, rgba(0,0,0,.6) 100%)'}} />
    </AbsoluteFill>
  );
};

/** 3D brand cube built from six CSS faces; rotates with the frame. */
export const Cube3D: React.FC<{colors: Colors; size?: number; rotateY?: number; rotateX?: number; float?: number}> = ({colors, size = 230, rotateY = 0, rotateX = -16, float = 0}) => {
  const half = size / 2;
  const faceStyle = (transform: string, background: string): React.CSSProperties => ({
    position: 'absolute',
    inset: 0,
    borderRadius: size * 0.105,
    border: `${Math.max(3, size * 0.017)}px solid rgba(255,255,255,.6)`,
    background,
    transform,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: `inset 0 0 ${size * 0.2}px rgba(255,255,255,.22), 0 0 ${size * 0.16}px ${colors.primary}55`,
    backfaceVisibility: 'visible',
  });
  return (
    <div style={{width: size, height: size, perspective: size * 6.5, position: 'relative'}}>
      <div style={{position: 'absolute', width: size * 2.6, height: size * 2.6, left: -size * 0.8, top: -size * 0.8, borderRadius: '50%', background: `radial-gradient(circle, ${colors.primary}66, ${colors.secondary}3a 42%, transparent 70%)`, filter: `blur(${size * 0.09}px)`}} />
      <div
        style={{
          position: 'relative',
          width: size,
          height: size,
          transformStyle: 'preserve-3d',
          transform: `translateY(${float}px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) rotateZ(-4deg)`,
        }}
      >
        <div style={faceStyle(`translateZ(${half}px)`, `linear-gradient(145deg, ${colors.primary}, ${colors.secondary})`)}>
          <span style={{fontFamily: 'Cairo, monospace', fontWeight: 900, fontSize: size * 0.4, color: '#fff', direction: 'ltr', letterSpacing: -size * 0.02, textShadow: `0 ${size * 0.02}px ${size * 0.045}px rgba(6,9,19,.55)`}}>&lt;/&gt;</span>
        </div>
        <div style={faceStyle(`rotateY(180deg) translateZ(${half}px)`, `linear-gradient(145deg, ${colors.secondary}, ${colors.bg})`)}>
          <span style={{fontFamily: 'Cairo, monospace', fontWeight: 900, fontSize: size * 0.33, color: 'rgba(255,255,255,.85)', direction: 'ltr'}}>{'{ }'}</span>
        </div>
        <div style={faceStyle(`rotateY(90deg) translateZ(${half}px)`, `linear-gradient(145deg, ${colors.accent}, ${colors.primary})`)} />
        <div style={faceStyle(`rotateY(-90deg) translateZ(${half}px)`, `linear-gradient(145deg, ${colors.secondary}, ${colors.accent})`)} />
        <div style={faceStyle(`rotateX(90deg) translateZ(${half}px)`, `linear-gradient(145deg, ${colors.primary}, ${colors.accent})`)} />
        <div style={faceStyle(`rotateX(-90deg) translateZ(${half}px)`, `linear-gradient(145deg, ${colors.bg}, ${colors.secondary})`)} />
      </div>
    </div>
  );
};

export const Chip: React.FC<{text?: string; colors: Colors; u: number; delay?: number}> = ({text, colors, u, delay = 0}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (!text) return null;
  const s = spring({frame: frame - delay, fps, config: {damping: 13, mass: 0.6}});
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 14 * u,
        padding: `${14 * u}px ${30 * u}px`,
        borderRadius: 999,
        fontWeight: 700,
        fontSize: 30 * u,
        color: '#E2E8F0',
        background: 'rgba(255,255,255,.07)',
        border: `${2 * u}px solid rgba(255,255,255,.16)`,
        transform: `translateY(${(1 - s) * 40 * u}px) scale(${0.8 + 0.2 * s})`,
        opacity: Math.min(1, s * 1.4),
      }}
    >
      <span style={{width: 14 * u, height: 14 * u, borderRadius: '50%', background: colors.accent, boxShadow: `0 0 ${16 * u}px ${colors.accent}`}} />
      {text}
    </div>
  );
};

export const BrandRow: React.FC<{brand: {name: string; handle: string}; colors: Colors; u: number; delay?: number; width: number}> = ({brand, colors, u, delay = 0, width}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const s = spring({frame: frame - delay, fps, config: {damping: 16}});
  return (
    <div
      style={{
        position: 'absolute',
        left: width * 0.068,
        right: width * 0.068,
        bottom: 196 * u,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        opacity: Math.min(1, s),
        transform: `translateY(${(1 - s) * 30 * u}px)`,
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', gap: 16 * u}}>
        <div style={{width: 58 * u, height: 58 * u, borderRadius: 15 * u, background: `linear-gradient(135deg, ${colors.primary}, ${colors.secondary} 50%, ${colors.accent})`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Cairo, monospace', fontWeight: 900, fontSize: 22 * u, color: '#fff', direction: 'ltr'}}>&lt;/&gt;</div>
        <div style={{lineHeight: 1.05}}>
          <div style={{fontWeight: 900, fontSize: 34 * u}}>{brand.name}</div>
          <div style={{fontFamily: 'Cairo, monospace', fontSize: 23 * u, color: '#94A3B8', direction: 'ltr'}}>{brand.handle}</div>
        </div>
      </div>
      <div style={{display: 'flex', gap: 10 * u}}>
        {[colors.primary, colors.secondary, colors.accent].map((c, i) => (
          <span key={i} style={{width: 13 * u, height: 13 * u, borderRadius: '50%', background: c}} />
        ))}
      </div>
    </div>
  );
};

/** Font-size heuristic shared by Remotion templates (keeps Arabic headlines inside the safe area). */
export const fitSize = (text: string, base: number, min: number, maxLines: number, columnPx: number, charFactor = 0.56) => {
  const len = String(text || '').replace(/\*/g, '').trim().length || 1;
  const perLine = Math.ceil(len / maxLines);
  return Math.max(min, Math.min(base, Math.floor(columnPx / (perLine * charFactor))));
};

/** Renders headline text, turning *word* tokens into a gradient highlight. */
export const Emph: React.FC<{text?: string; colors: Colors}> = ({text, colors}) => {
  const tokens = String(text || '').split(/\s+/).filter(Boolean);
  return (
    <>
      {tokens.map((tok, i) => {
        const strong = /^\*.*\*$/.test(tok);
        const clean = tok.replace(/^\*|\*$/g, '').replace(/\*/g, '');
        if (strong) {
          return (
            <React.Fragment key={i}>
              <span
                style={{
                  background: `linear-gradient(100deg, ${colors.primary}, ${colors.secondary} 55%, ${colors.accent})`,
                  WebkitBackgroundClip: 'text',
                  backgroundClip: 'text',
                  color: 'transparent',
                  padding: '0 4px',
                }}
              >
                {clean}
              </span>
              {i < tokens.length - 1 ? ' ' : null}
            </React.Fragment>
          );
        }
        return (
          <React.Fragment key={i}>
            {clean}
            {i < tokens.length - 1 ? ' ' : null}
          </React.Fragment>
        );
      })}
    </>
  );
};

/** Deterministic pseudo-random helper (same frame → same pixels). */
export const rand = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export const clampInterp = (frame: number, input: [number, number], output: [number, number], easing?: (t: number) => number) =>
  interpolate(frame, input, output, {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing});
