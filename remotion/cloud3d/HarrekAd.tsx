import React, {useEffect, useState} from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  Sequence,
  continueRender,
  delayRender,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export const FPS = 24;
export const HOOK_FRAMES = 48;      // 2s HyperFrames hook
export const BLENDER_FRAMES = 120;  // 5s Blender clip
export const CAROUSEL_FRAMES = 120; // 5s Remotion carousel
export const STATEMENT_FRAMES = 72; // 3s HyperFrames statement
export const ENDCARD_FRAMES = 120;  // 5s Remotion end card
export const TOTAL_FRAMES = HOOK_FRAMES + BLENDER_FRAMES + CAROUSEL_FRAMES + STATEMENT_FRAMES + ENDCARD_FRAMES;

const FALLBACK = {bg: '#0B0908', hero: '#FF6B2C', accent: '#C24A2A', cream: '#F4EDE1', gold: '#E8B45A'};

export type HarrekAdProps = {
  hook?: string;
  statement?: string;
  clip?: string;
  title?: string;
  cta?: string;
  palette?: typeof FALLBACK;
};

const isRtl = (s: string) => /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(s || '');

const useCairo = () => {
  const [handle] = useState(() => delayRender('cairo-font'));
  useEffect(() => {
    let done = false;
    const finish = () => { if (!done) { done = true; continueRender(handle); } };
    const face = new FontFace('HarrekCairo', `url(${staticFile('Cairo.ttf')})`, { weight: '400 900', style: 'normal' });
    face.load().then((loaded) => { document.fonts.add(loaded); finish(); }).catch(finish);
    return finish;
  }, [handle]);
};

const Card: React.FC<{text: string; sub: string; c: typeof FALLBACK; delay: number}> = ({text, sub, c, delay}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = spring({frame: frame - delay, fps, config: {damping: 14, stiffness: 150, mass: 0.7}});
  if (frame < delay) return null;
  return (
    <div style={{
      opacity: Math.min(1, p * 1.4),
      transform: `translateY(${(1 - p) * 60}px) scale(${0.9 + p * 0.1})`,
      padding: '40px 60px 46px',
      borderRadius: 36,
      background: 'rgba(17,13,11,0.62)',
      border: `2px solid ${c.gold}55`,
      textAlign: 'center',
      fontFamily: 'HarrekCairo, Tajawal, sans-serif',
      direction: 'rtl',
      boxShadow: '0 18px 50px rgba(0,0,0,0.45)',
      minWidth: 260,
    }}>
      <div style={{fontWeight: 900, fontSize: 74, color: c.cream, lineHeight: 1.1}}>{text}</div>
      <div style={{marginTop: 14, fontWeight: 700, fontSize: 34, color: c.gold}}>{sub}</div>
    </div>
  );
};

const Carousel: React.FC<{c: typeof FALLBACK}> = ({c}) => {
  const frame = useCurrentFrame();
  const items = [
    {text: 'الريحة', sub: 'بن طازج'},
    {text: 'الطعم', sub: 'دافي ومتوازن'},
    {text: 'الصباح', sub: 'بداية لطيفة'},
  ];
  return (
    <AbsoluteFill style={{backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center'}}>
      <div style={{
        position: 'absolute', inset: 0,
        background: `radial-gradient(900px 900px at 50% 45%, ${c.hero}44, transparent 62%)`,
      }} />
      <div style={{display: 'flex', flexDirection: 'row', gap: 28, alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', padding: '0 60px'}}>
        {items.map((it, i) => (
          <Card key={i} text={it.text} sub={it.sub} c={c} delay={8 + i * 14} />
        ))}
      </div>
    </AbsoluteFill>
  );
};

const EndCard: React.FC<{title: string; cta: string; c: typeof FALLBACK}> = ({title, cta, c}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const p = spring({frame, fps, config: {damping: 12, stiffness: 120, mass: 0.8}});
  const ctaPop = spring({frame: frame - 24, fps, config: {damping: 13, stiffness: 140, mass: 0.7}});
  return (
    <AbsoluteFill style={{backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center'}}>
      <div style={{
        position: 'absolute', inset: 0,
        background: `radial-gradient(1000px 1000px at 50% 48%, ${c.hero}55, transparent 60%)`,
      }} />
      <div style={{textAlign: 'center', fontFamily: 'HarrekCairo, Tajawal, sans-serif', direction: 'rtl'}}>
        <div style={{
          fontWeight: 900, fontSize: 150, lineHeight: 1.05, color: c.cream,
          opacity: Math.min(1, p * 1.3), transform: `translateY(${(1-p)*60}px) scale(${0.86+p*0.14})`,
          background: `linear-gradient(180deg, ${c.cream} 30%, ${c.gold} 100%)`,
          WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent',
        }}>
          {title}
        </div>
        <div style={{
          marginTop: 60,
          opacity: Math.min(1, ctaPop * 1.4),
          transform: `scale(${0.7 + ctaPop * 0.3})`,
          display: 'inline-block',
          padding: '26px 70px 32px',
          borderRadius: 999,
          background: `linear-gradient(135deg, ${c.hero} 0%, ${c.accent} 70%, #8f3219 100%)`,
          color: '#160C07',
          fontWeight: 900, fontSize: 52, lineHeight: 1,
          boxShadow: `0 0 50px ${c.hero}8c, 0 18px 40px rgba(0,0,0,0.5)`,
        }}>
          {cta || 'اطلبها اليوم'}
        </div>
      </div>
    </AbsoluteFill>
  );
};


const BlenderOverlay: React.FC<{c: typeof FALLBACK}> = ({c}) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [8, 22], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 260, pointerEvents: 'none'}}>
      <div style={{
        opacity,
        padding: '18px 46px 22px',
        borderRadius: 999,
        background: 'rgba(17,13,11,0.55)',
        border: `2px solid ${c.gold}66`,
        color: c.cream,
        fontFamily: 'HarrekCairo, Tajawal, sans-serif',
        fontWeight: 900,
        fontSize: 58,
        direction: 'rtl',
        textShadow: `0 0 24px ${c.hero}66`,
        boxShadow: '0 14px 40px rgba(0,0,0,0.4)',
      }}>
        من أول رشفة
      </div>
    </AbsoluteFill>
  );
};

export const HarrekAd: React.FC<HarrekAdProps> = ({hook, statement, clip, title, cta, palette}) => {
  useCairo();
  const c = {...FALLBACK, ...(palette || {})};
  const hookSrc = hook || 'hf-intro.mp4';
  const statementSrc = statement || 'hf-statement.mp4';
  const clipSrc = clip || 'blender-clip.mp4';
  return (
    <AbsoluteFill style={{backgroundColor: c.bg}}>
      <Sequence from={0} durationInFrames={HOOK_FRAMES} premountFor={HOOK_FRAMES}>
        <OffthreadVideo src={staticFile(hookSrc)} muted style={{width:'100%',height:'100%'}} />
      </Sequence>
      <Sequence from={HOOK_FRAMES} durationInFrames={BLENDER_FRAMES} premountFor={FPS}>
        <OffthreadVideo src={staticFile(clipSrc)} muted style={{width:'100%',height:'100%'}} />
        <BlenderOverlay c={c} />
      </Sequence>
      <Sequence from={HOOK_FRAMES + BLENDER_FRAMES} durationInFrames={CAROUSEL_FRAMES} premountFor={FPS}>
        <Carousel c={c} />
      </Sequence>
      <Sequence from={HOOK_FRAMES + BLENDER_FRAMES + CAROUSEL_FRAMES} durationInFrames={STATEMENT_FRAMES} premountFor={FPS}>
        <OffthreadVideo src={staticFile(statementSrc)} muted style={{width:'100%',height:'100%'}} />
      </Sequence>
      <Sequence from={HOOK_FRAMES + BLENDER_FRAMES + CAROUSEL_FRAMES + STATEMENT_FRAMES} durationInFrames={ENDCARD_FRAMES} premountFor={FPS}>
        <EndCard title={title || 'قهوة ياسمين'} cta={cta || 'اطلبها اليوم'} c={c} />
      </Sequence>
    </AbsoluteFill>
  );
};
