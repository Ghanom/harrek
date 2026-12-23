import React from 'react';
import {AbsoluteFill, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig, interpolate, spring} from 'remotion';
import {useHarrekFonts, fontCss} from './components';

export const AlgeriaTunisia: React.FC = () => {
  useHarrekFonts();
  const frame = useCurrentFrame();
  const {width, height, durationInFrames, fps} = useVideoConfig();
  const u = Math.min(width / 1080, height / 1920);
  const titleIn = spring({frame, fps, config: {damping: 14, mass: 0.7}});
  const labelIn = spring({frame: frame - 24, fps, config: {damping: 14, mass: 0.7}});
  const lineGrow = interpolate(frame, [24, 58], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const titleY = interpolate(titleIn, [0, 1], [-50 * u, 0]);
  const algX = 0.20 * width;
  const tunX = 0.80 * width;
  const midY = 0.50 * height;
  const algTargetX = 0.36 * width;
  const tunTargetX = 0.64 * width;
  const targetY = 0.46 * height;

  return (
    <AbsoluteFill style={{background: '#060913', overflow: 'hidden', fontFamily: 'Tajawal, Cairo, sans-serif'}}>
      <style dangerouslySetInnerHTML={{__html: fontCss()}} />
      <OffthreadVideo
        src={staticFile('algeria-bg.mp4')}
        muted
        style={{position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover'}}
      />
      <AbsoluteFill style={{background: 'radial-gradient(circle at 50% 44%, transparent 34%, rgba(0,0,0,0.42) 100%)', pointerEvents: 'none'}} />

      {/* Title */}
      <div
        style={{
          position: 'absolute',
          top: 112 * u,
          left: 0,
          right: 0,
          textAlign: 'center',
          opacity: Math.min(1, titleIn * 1.3),
          transform: `translateY(${titleY}px)`,
          pointerEvents: 'none',
        }}
      >
        <div style={{fontSize: 82 * u, fontWeight: 900, color: '#F8FAFC', letterSpacing: -1 * u, textShadow: '0 6px 28px rgba(0,0,0,0.75)'}}>
          الجزائر وتونس
        </div>
        <div style={{marginTop: 14 * u, fontSize: 34 * u, fontWeight: 700, color: '#D4AF37', textShadow: '0 4px 18px rgba(0,0,0,0.7)'}}>
          كرة أرضية ثلاثي الأبعاد · موشن جرافيك
        </div>
      </div>

      {/* Leader lines */}
      <svg width={width} height={height} style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
        <line x1={algX} y1={midY} x2={algTargetX} y2={targetY} stroke="#22C55E" strokeWidth={3 * u} strokeLinecap="round" opacity={lineGrow} />
        <line x1={tunX} y1={midY} x2={tunTargetX} y2={targetY} stroke="#EF4444" strokeWidth={3 * u} strokeLinecap="round" opacity={lineGrow} />
        <circle cx={algTargetX} cy={targetY} r={7 * u} fill="#22C55E" opacity={lineGrow} />
        <circle cx={tunTargetX} cy={targetY} r={7 * u} fill="#EF4444" opacity={lineGrow} />
      </svg>

      {/* Labels */}
      <div style={{position: 'absolute', left: 58 * u, top: midY - 44 * u, opacity: labelIn, transform: `translateX(${(1 - labelIn) * -30 * u}px)`, pointerEvents: 'none'}}>
        <div style={{display: 'inline-block', padding: `${14 * u}px ${28 * u}px`, borderRadius: 999, background: 'rgba(10,20,14,0.72)', border: `2px solid #22C55E`, boxShadow: '0 8px 24px rgba(0,0,0,0.45)'}}>
          <span style={{fontSize: 40 * u, fontWeight: 900, color: '#86EFAC'}}>الجزائر</span>
        </div>
      </div>
      <div style={{position: 'absolute', right: 58 * u, top: midY - 44 * u, opacity: labelIn, transform: `translateX(${(1 - labelIn) * 30 * u}px)`, pointerEvents: 'none'}}>
        <div style={{display: 'inline-block', padding: `${14 * u}px ${28 * u}px`, borderRadius: 999, background: 'rgba(20,10,10,0.72)', border: `2px solid #EF4444`, boxShadow: '0 8px 24px rgba(0,0,0,0.45)'}}>
          <span style={{fontSize: 40 * u, fontWeight: 900, color: '#FCA5A5'}}>تونس</span>
        </div>
      </div>

      {/* Footer note */}
      <div style={{position: 'absolute', bottom: 86 * u, left: 0, right: 0, textAlign: 'center', opacity: interpolate(frame, [120, 160], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}), pointerEvents: 'none'}}>
        <div style={{fontSize: 28 * u, fontWeight: 700, color: '#E2E8F0', textShadow: '0 4px 16px rgba(0,0,0,0.7)'}}>
          حدود <span dir="ltr" style={{unicodeBidi: 'isolate'}}>Natural Earth</span> · <span dir="ltr" style={{unicodeBidi: 'isolate'}}>10</span> ثوانٍ · <span dir="ltr" style={{unicodeBidi: 'isolate'}}>30</span> إطار/ثانية · <span dir="ltr" style={{unicodeBidi: 'isolate'}}>1080×1920</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
