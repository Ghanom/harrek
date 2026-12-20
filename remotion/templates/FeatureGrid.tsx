import React from 'react';
import {AbsoluteFill, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {Backdrop, BrandRow, Chip, Emph, fitSize} from '../components';
import type {TplProps} from '../types';

/** 2x2 grid of numbered feature / step cards that pop in with springs. */
export const FeatureGrid: React.FC<TplProps> = ({scene, colors, brand, u, width, height}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const wide = width > height * 1.2;
  const short = !wide && height < width * 1.3; // square
  const items = (scene.items && scene.items.length ? scene.items : ['وصف واحد', 'Storyboard', 'رندر ودمج', 'فحص ذاتي']).slice(0, 4);
  while (items.length < 4) items.push(['وصف واحد', 'Storyboard', 'رندر ودمج', 'فحص ذاتي'][items.length]);
  const headSize = fitSize(scene.headline, 104, 64, 2, 900);
  const palette = [colors.primary, colors.secondary, colors.accent, colors.primary];
  const intro = spring({frame, fps, config: {damping: 15, mass: 0.8}});

  return (
    <AbsoluteFill style={{fontFamily: 'Tajawal, sans-serif', color: '#fff', direction: 'rtl'}}>
      <Backdrop colors={colors} styleName={scene.style} variant="stripes" />

      <div
        style={
          wide
            ? {position: 'absolute', top: 0, bottom: 0, right: '5%', width: '40%', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center', padding: `0 ${30 * u}px`}
            : {position: 'absolute', top: (short ? 90 : 150) * u, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: `0 ${60 * u}px`}
        }
      >
        <Chip text={scene.badge} colors={colors} u={u} delay={4} />
        <h1 style={{margin: `${28 * u}px 0 0`, fontSize: headSize * u, fontWeight: 900, lineHeight: 1.18, textShadow: `0 ${10 * u}px ${36 * u}px rgba(0,0,0,.6)`, opacity: intro, transform: `translateY(${(1 - intro) * 80 * u}px)`}}><Emph text={scene.headline} colors={colors} /></h1>
        {scene.subtext ? <p style={{margin: `${22 * u}px 0 0`, fontSize: 34 * u, color: '#CBD5E1', fontWeight: 400, lineHeight: 1.4, maxHeight: 74 * u, overflow: 'hidden', opacity: Math.min(1, frame / 18)}}>{scene.subtext}</p> : null}
      </div>

      <div
        style={
          wide
            ? {position: 'absolute', top: 0, bottom: 0, left: '2%', width: '52%', display: 'flex', alignItems: 'center', justifyContent: 'center'}
            : {position: 'absolute', top: (short ? 430 : 545) * u, left: 0, right: 0, display: 'flex', justifyContent: 'center'}
        }
      >
        <div style={{display: 'grid', gridTemplateColumns: `${460 * u}px ${460 * u}px`, gap: `${(short ? 28 : 32) * u}px`}}>
          {items.map((item, i) => {
            const sp = spring({frame: frame - (16 + i * 9), fps, config: {damping: 12, mass: 0.65, stiffness: 130}});
            const c = palette[i % 4];
            const float = Math.sin((frame + i * 22) / 26) * 6 * u;
            return (
              <div
                key={i}
                style={{
                  height: (short ? 270 : 340) * u,
                  borderRadius: 36 * u,
                  padding: 3 * u,
                  background: `linear-gradient(140deg, ${c}, ${colors.secondary}66 55%, ${colors.accent}55)`,
                  opacity: Math.min(1, sp * 1.3),
                  transform: `translateY(${(1 - sp) * 90 * u + float}px) scale(${0.82 + 0.18 * sp}) rotate(${(1 - sp) * (i % 2 ? 3 : -3)}deg)`,
                  boxShadow: `0 ${26 * u}px ${60 * u}px rgba(0,0,0,.5), 0 0 ${40 * u * sp}px ${c}44`,
                }}
              >
                <div style={{width: '100%', height: '100%', borderRadius: 33 * u, background: 'linear-gradient(160deg, rgba(19,28,54,.97), rgba(8,12,26,.98))', padding: `${34 * u}px ${34 * u}px`, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', position: 'relative', overflow: 'hidden'}}>
                  <div style={{position: 'absolute', width: 200 * u, height: 200 * u, borderRadius: '50%', background: c, filter: `blur(${60 * u}px)`, opacity: 0.26, right: -50 * u, top: -60 * u}} />
                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                    <span style={{fontFamily: 'Cairo, monospace', fontWeight: 900, fontSize: 70 * u, lineHeight: 1, color: c, textShadow: `0 0 ${26 * u}px ${c}88`}}>{String(i + 1).padStart(2, '0')}</span>
                    <span style={{width: 44 * u, height: 44 * u, borderRadius: '50%', border: `${3 * u}px solid ${c}`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                      <svg width={24 * u} height={24 * u} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    </span>
                  </div>
                  <div style={{fontSize: fitSize(item, 48, 34, 2, 380, 0.58) * u, fontWeight: 900, lineHeight: 1.3, textAlign: 'right', overflow: 'hidden'}}><Emph text={item} colors={colors} /></div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <BrandRow brand={brand} colors={colors} u={u} width={width} delay={52} />
    </AbsoluteFill>
  );
};
