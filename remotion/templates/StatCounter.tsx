import React from 'react';
import {AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Backdrop, BrandRow, Chip, Emph, fitSize} from '../components';
import type {TplProps} from '../types';

/** Animated number counter inside a glowing progress ring. */
export const StatCounter: React.FC<TplProps> = ({scene, colors, brand, u, width, height}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const D = Math.max(1, Math.round(scene.duration * fps));
  const wide = width > height * 1.2; // landscape
  const short = !wide && height < width * 1.3; // square
  const t = Math.min(1, frame / (D * 0.72));
  const eased = Easing.out(Easing.cubic)(t);
  const target = Number.isFinite(scene.number as number) && (scene.number as number) > 0 ? Number(scene.number) : 10;
  const value = Math.round(target * eased);
  const fmt = (n: number) => (n >= 1000 ? n.toLocaleString('en-US') : String(n));
  const size = (wide ? 600 : short ? 540 : 600) * u;
  const r = 232 * u;
  const C = 2 * Math.PI * r;
  const progress = Math.max(0.04, eased);
  const headSize = fitSize(scene.headline, 88, 56, 2, 920);
  const ringIn = spring({frame, fps, config: {damping: 14, mass: 0.8}});

  const headline = (
    <h1 style={{margin: 0, fontSize: headSize * u, fontWeight: 900, lineHeight: 1.2, textShadow: `0 ${8 * u}px ${30 * u}px rgba(0,0,0,.6)`, opacity: Math.min(1, frame / 16)}}><Emph text={scene.headline} colors={colors} /></h1>
  );
  const subtext = scene.subtext ? (
    <p
      style={{
        margin: `${22 * u}px auto 0`,
        maxWidth: 880 * u,
        fontSize: (wide ? 44 : 40) * u,
        fontWeight: 400,
        lineHeight: 1.5,
        color: '#F4EDE1',
        opacity: interpolate(frame, [14, 32], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}),
      }}
    >
      {scene.subtext}
    </p>
  ) : null;

  const ring = (
    <div style={{position: 'relative', width: size, height: size, transform: `scale(${0.6 + 0.4 * ringIn}) rotate(${(1 - ringIn) * -30}deg)`, opacity: Math.min(1, ringIn * 1.4)}}>
      <div style={{position: 'absolute', inset: 60 * u, borderRadius: '50%', background: `radial-gradient(circle, ${colors.secondary}55, transparent 68%)`, filter: `blur(${30 * u}px)`}} />
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{position: 'absolute', inset: 0, transform: 'rotate(-90deg)'}}>
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={colors.primary} />
            <stop offset="50%" stopColor={colors.secondary} />
            <stop offset="100%" stopColor={colors.accent} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.09)" strokeWidth={26 * u} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#ringGrad)"
          strokeWidth={26 * u}
          strokeLinecap="round"
          strokeDasharray={`${C * progress} ${C}`}
          style={{filter: `drop-shadow(0 0 ${14 * u}px ${colors.primary}aa)`}}
        />
      </svg>
      {/* orbiting satellites */}
      {[0, 1, 2].map((i) => {
        const ang = ((frame * (1.6 + i * 0.5) + i * 120) * Math.PI) / 180;
        const rr = r;
        const c = [colors.primary, colors.accent, colors.secondary][i];
        return <div key={i} style={{position: 'absolute', left: size / 2 + Math.cos(ang) * rr - 12 * u, top: size / 2 + Math.sin(ang) * rr - 12 * u, width: 24 * u, height: 24 * u, borderRadius: '50%', background: c, boxShadow: `0 0 ${20 * u}px ${c}`}} />;
      })}
      <div style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', direction: 'ltr', gap: 6 * u}}>
        {scene.prefix ? <span style={{fontSize: 96 * u, fontWeight: 900, color: colors.primary, fontFamily: 'Cairo, sans-serif'}}>{scene.prefix}</span> : null}
        <span
          style={{
            fontFamily: 'Tajawal, sans-serif',
            fontWeight: 900,
            fontSize: 210 * u,
            lineHeight: 1,
            background: `linear-gradient(160deg, #fff 20%, ${colors.primary} 70%, ${colors.accent})`,
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            filter: `drop-shadow(0 ${8 * u}px ${24 * u}px rgba(0,0,0,.55))`,
            minWidth: 220 * u,
            textAlign: 'center',
          }}
        >
          {fmt(value)}
        </span>
        {scene.suffix ? <span style={{fontSize: 110 * u, fontWeight: 900, color: colors.accent, fontFamily: 'Cairo, sans-serif'}}>{scene.suffix}</span> : null}
      </div>
    </div>
  );

  // Wide: ring on the left, copy on the right. Square: compact vertical stack above the bottom captions.
  const ringBox = wide
    ? {position: 'absolute' as const, left: '2%', top: 0, bottom: 0, width: '48%', display: 'flex', justifyContent: 'center', alignItems: 'center'}
    : {position: 'absolute' as const, top: (short ? 260 : 420) * u, left: 0, right: 0, height: size, display: 'flex', justifyContent: 'center', alignItems: 'center'};
  const textBox = wide
    ? {position: 'absolute' as const, right: '5%', top: 0, bottom: 0, width: '44%', display: 'flex', flexDirection: 'column' as const, justifyContent: 'center', alignItems: 'center', textAlign: 'center' as const, padding: `0 ${30 * u}px`}
    : {position: 'absolute' as const, top: (short ? 820 : 1080) * u, left: 0, right: 0, textAlign: 'center' as const, padding: `0 ${72 * u}px`};

  return (
    <AbsoluteFill style={{fontFamily: 'Tajawal, sans-serif', color: '#fff', direction: 'rtl'}}>
      <Backdrop colors={colors} styleName={scene.style} variant="dots" />

      {wide ? null : (
        <div style={{position: 'absolute', top: (short ? 80 : 140) * u, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: `0 ${60 * u}px`}}>
          <Chip text={scene.badge} colors={colors} u={u} delay={4} />
        </div>
      )}

      <div style={ringBox}>{ring}</div>

      <div style={textBox}>
        {wide ? (
          <div style={{marginBottom: 26 * u}}>
            <Chip text={scene.badge} colors={colors} u={u} delay={4} />
          </div>
        ) : null}
        {headline}
        {subtext}
      </div>

      <BrandRow brand={brand} colors={colors} u={u} width={width} delay={22} />
    </AbsoluteFill>
  );
};
