import React from 'react';
import {AbsoluteFill, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Backdrop, BrandRow, Chip, Emph, fitSize, rand} from '../components';
import type {TplProps} from '../types';

/** 3D card carousel: cards sit on a ring and orbit under a fixed camera. */
export const Cards3D: React.FC<TplProps> = ({scene, colors, brand, u, width, height}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const D = Math.max(1, Math.round(scene.duration * fps));
  const wide = width > height * 1.2;
  const short = !wide && height < width * 1.3; // square
  const tall = !wide && !short; // portrait
  const t = Math.min(1, frame / D);
  const items = (scene.items && scene.items.length >= 3 ? scene.items : ['وصف واحد إلى Storyboard', 'Motion Graphics احترافي', 'صوت عربي وسابتايتل']).slice(0, 4);
  const n = items.length;
  const spread = 360 / n;
  const radius = (tall ? 300 : (n >= 4 ? 260 : 220)) * u;
  const rot = -spread * 0.42 + t * (n - 0.16) * spread;

  const headSize = fitSize(scene.headline, 100, 62, 2, 900);
  const intro = spring({frame, fps, config: {damping: 15, mass: 0.8}});

  return (
    <AbsoluteFill style={{fontFamily: 'Tajawal, sans-serif', color: '#fff', direction: 'rtl'}}>
      <Backdrop colors={colors} styleName={scene.style} variant="grid" />

      <div
        style={
          wide
            ? {position: 'absolute', top: 0, bottom: 0, right: '5%', width: '40%', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', padding: `0 ${30 * u}px`}
            : {position: 'absolute', top: (tall ? 100 : 165) * u, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: `0 ${76 * u}px`}
        }
      >
        <Chip text={scene.badge} colors={colors} u={u} delay={4} />
        <h1
          style={{
            margin: `${28 * u}px 0 0`,
            fontSize: headSize * u,
            fontWeight: 900,
            lineHeight: 1.18,
            textShadow: `0 ${10 * u}px ${36 * u}px rgba(0,0,0,.6)`,
            opacity: intro,
            transform: `translateY(${(1 - intro) * 80 * u}px)`,
          }}
        >
          <Emph text={scene.headline} colors={colors} />
        </h1>
        {scene.subtext ? (
          <p style={{margin: `${16 * u}px 0 0`, maxWidth: 920 * u, fontSize: 42 * u, fontWeight: 400, color: '#CBD5E1', lineHeight: 1.5, opacity: Math.min(1, Math.max(0, frame / 16))}}>{scene.subtext}</p>
        ) : null}
      </div>

      {/* Carousel stage */}
      <div
        style={
          wide
            ? {position: 'absolute', top: 0, bottom: 0, left: '2%', width: '52%', perspective: 1800 * u, opacity: intro, transform: `translateY(${(1 - intro) * 120 * u}px)`}
            : {position: 'absolute', top: (tall ? 400 : (short ? 420 : 560)) * u, left: 0, right: 0, height: (tall ? 1000 : 720) * u, perspective: 1800 * u, opacity: intro, transform: `translateY(${(1 - intro) * 120 * u}px)`}
        }
      >
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: 0,
            height: 0,
            transformStyle: 'preserve-3d',
            transform: `translateY(-60px) rotateY(${rot}deg)`,
          }}
        >
          {items.map((item, i) => {
            const raw = (((i * spread - rot) % 360) + 540) % 360 - 180; // -180..180
            const front = Math.max(0, Math.cos((raw * Math.PI) / 180));
            const wCard = (tall ? 800 : 640) * u;
            const hCard = (tall ? 560 : 440) * u;
            // Side cards step back into soft ghosts so their text never fights the front card.
            const opacity = 0.10 + 0.90 * Math.pow(front, 1.4);
            const scale = 0.78 + 0.24 * front;
            // Only the card facing the camera shows its copy; side cards stay as clean colour frames.
            const textOpacity = Math.min(1, Math.max(0, (front - 0.86) / 0.11));
            return (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  left: -wCard / 2,
                  top: -hCard / 2,
                  width: wCard,
                  height: hCard,
                  transformStyle: 'preserve-3d',
                  transform: `rotateY(${i * spread}deg) translateZ(${radius}px) rotateY(${-(i * spread) - rot}deg) scale(${scale})`,
                  opacity,
                  filter: `blur(${(1 - front) * 3.5 * u}px)`,
                  zIndex: Math.round(front * 100),
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    borderRadius: 40 * u,
                    padding: 3 * u,
                    background: `linear-gradient(135deg, ${colors.primary}, ${colors.secondary} 50%, ${colors.accent})`,
                    boxShadow: `0 ${36 * u}px ${80 * u}px rgba(0,0,0,.55), 0 0 ${60 * u * front}px ${colors.secondary}88`,
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      borderRadius: 37 * u,
                      background: 'linear-gradient(160deg, rgba(19,28,54,.97), rgba(8,12,26,.98))',
                      padding: `${52 * u}px ${48 * u}px`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      position: 'relative',
                      overflow: 'hidden',
                    }}
                  >
                    <div style={{position: 'absolute', width: 260 * u, height: 260 * u, borderRadius: '50%', background: [colors.primary, colors.secondary, colors.accent][i % 3], filter: `blur(${70 * u}px)`, opacity: 0.28, left: -60 * u, top: -70 * u}} />
                    <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: 0.25 + 0.75 * textOpacity}}>
                      <span
                        style={{
                          fontFamily: 'Cairo, monospace',
                          fontWeight: 900,
                          fontSize: 86 * u,
                          lineHeight: 1,
                          background: `linear-gradient(120deg, ${colors.primary}, ${colors.accent})`,
                          WebkitBackgroundClip: 'text',
                          backgroundClip: 'text',
                          color: 'transparent',
                        }}
                      >
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span style={{width: 56 * u, height: 56 * u, borderRadius: 16 * u, background: `${[colors.primary, colors.secondary, colors.accent][i % 3]}26`, border: `${2 * u}px solid ${[colors.primary, colors.secondary, colors.accent][i % 3]}88`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Cairo, monospace', fontWeight: 900, fontSize: 24 * u, color: [colors.primary, colors.secondary, colors.accent][i % 3], direction: 'ltr'}}>
                        &lt;/&gt;
                      </span>
                    </div>
                    <div style={{fontSize: 56 * u, fontWeight: 900, lineHeight: 1.28, textAlign: 'right', textShadow: `0 ${6 * u}px ${24 * u}px rgba(0,0,0,.5)`, opacity: textOpacity}}><Emph text={item} colors={colors} /></div>
                    <div style={{display: 'flex', gap: 10 * u}}>
                      {items.map((_, k) => (
                        <span key={k} style={{height: 8 * u, width: k === i ? 56 * u : 22 * u, borderRadius: 99, background: k === i ? `linear-gradient(90deg, ${colors.primary}, ${colors.accent})` : 'rgba(255,255,255,.18)'}} />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* floating code sparks */}
      {Array.from({length: 10}).map((_, i) => {
        const x = rand(i + 3) * width;
        const y0 = tall ? (120 * u + rand(i + 11) * (height - 240 * u)) : (560 * u + rand(i + 11) * 760 * u);
        const y = y0 + Math.sin((frame + i * 17) / 28) * 22 * u;
        const c = [colors.primary, colors.secondary, colors.accent][i % 3];
        return <div key={i} style={{position: 'absolute', left: x + Math.cos((frame + i * 13) / 40) * 16 * u, top: y, width: 12 * u, height: 12 * u, borderRadius: '50%', background: c, opacity: 0.5, boxShadow: `0 0 ${14 * u}px ${c}`}} />;
      })}

      <BrandRow brand={brand} colors={colors} u={u} width={width} delay={18} />
    </AbsoluteFill>
  );
};
