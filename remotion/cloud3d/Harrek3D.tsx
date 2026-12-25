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
import {FPS, INTRO_FRAMES} from './Root';

export type Harrek3DPalette = {
  bg: string;
  hero: string;
  accent: string;
  cream: string;
  gold: string;
};

export type Harrek3DProps = {
  intro: string;
  clip: string;
  clipSeconds: number;
  title: string;
  kicker: string;
  caption: string;
  cta: string;
  palette: Harrek3DPalette;
};

const FALLBACK: Harrek3DPalette = {bg: '#0B0908', hero: '#FF6B2C', accent: '#C24A2A', cream: '#F4EDE1', gold: '#E8B45A'};

const isRtl = (s: string) => /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(s || '');

// Cairo variable font shipped next to the clips in public/, loaded before the first frame.
const useCairo = () => {
  const [handle] = useState(() => delayRender('cairo-font'));
  useEffect(() => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        continueRender(handle);
      }
    };
    const face = new FontFace('HarrekCairo', `url(${staticFile('Cairo.ttf')})`, {
      weight: '400 900',
      style: 'normal',
    });
    face
      .load()
      .then((loaded) => {
        document.fonts.add(loaded);
        finish();
      })
      .catch(finish);
    return finish;
  }, [handle]);
};

/** Warm light that wipes the cut between the HyperFrames intro and the Blender clip. */
const CutFlash: React.FC<{c: Harrek3DPalette}> = ({c}) => {
  const frame = useCurrentFrame();
  const t = frame - (INTRO_FRAMES - 8);
  if (t < 0 || t > 26) return null;
  const peak = 10;
  const opacity = t <= peak ? (t / peak) * 0.85 : Math.max(0, 1 - (t - peak) / 16) * 0.85;
  return (
    <AbsoluteFill
      style={{
        opacity,
        background: `radial-gradient(900px 1100px at 50% 48%, rgba(255,214,170,0.95), ${c.hero} 38%, ${c.accent}88 62%, rgba(11,9,8,0) 82%)`,
        mixBlendMode: 'screen',
      }}
    />
  );
};

/** Small brand chip in the top bar over the 3D scene. */
const TopBrand: React.FC<{c: Harrek3DPalette}> = ({c}) => {
  const frame = useCurrentFrame();
  const start = INTRO_FRAMES + 6;
  const p = interpolate(frame, [start, start + 18], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  if (frame < start) return null;
  return (
    <AbsoluteFill style={{alignItems: 'center'}}>
      <div
        style={{
          marginTop: 84,
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          padding: '12px 30px 16px',
          borderRadius: 999,
          background: 'rgba(17,13,11,0.55)',
          border: '2px solid rgba(232,180,90,0.35)',
          opacity: p,
          transform: `translateY(${(1 - p) * -36}px)`,
          fontFamily: 'HarrekCairo, Tajawal, sans-serif',
          fontWeight: 900,
          fontSize: 40,
          direction: 'rtl',
          lineHeight: 1,
          color: c.cream,
          boxShadow: '0 12px 44px rgba(0,0,0,0.45)',
        }}
      >
        <span
          style={{
            width: 15,
            height: 15,
            borderRadius: 999,
            background: c.hero,
            boxShadow: `0 0 20px ${c.hero}`,
          }}
        />
        <span style={{paddingBottom: 6}}>كاسو</span>
        <span
          style={{
            fontSize: 22,
            letterSpacing: 4,
            color: c.gold,
            fontFamily: 'Cairo, sans-serif',
            direction: 'ltr',
            paddingBottom: 2,
          }}
        >
          HARREK
        </span>
      </div>
    </AbsoluteFill>
  );
};

/** Big animated Arabic headline over the 3D scene (Remotion shapes Arabic natively). */
const HeroTitle: React.FC<{c: Harrek3DPalette; title: string; kicker: string}> = ({c, title, kicker}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const start = INTRO_FRAMES + 14;
  if (frame < start) return null;
  const pop = spring({frame: frame - start, fps, config: {damping: 14, stiffness: 130, mass: 0.8}});
  const sub = interpolate(frame, [start + 16, start + 36], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});

  return (
    <AbsoluteFill style={{alignItems: 'center'}}>
      <div
        style={{
          position: 'absolute',
          top: 236,
          left: 70,
          right: 70,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          fontFamily: 'HarrekCairo, Tajawal, sans-serif',
          direction: isRtl(title) ? 'rtl' : 'ltr',
        }}
      >
        <div
          style={{
            fontWeight: 900,
            fontSize: 150,
            lineHeight: 1.05,
            letterSpacing: -2,
            opacity: Math.min(1, pop * 1.3),
            transform: `translateY(${(1 - pop) * 90}px) scale(${0.86 + pop * 0.14})`,
            background: `linear-gradient(180deg, ${c.cream} 30%, ${c.gold} 100%)`,
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            filter: 'drop-shadow(0 8px 24px rgba(0,0,0,0.45))',
            paddingBottom: 24,
          }}
        >
          {title}
        </div>
        <div
          style={{
            marginTop: 22,
            opacity: sub,
            transform: `translateY(${(1 - sub) * 26}px)`,
            fontWeight: 700,
            fontSize: 54,
            direction: isRtl(kicker) ? 'rtl' : 'ltr',
            color: 'rgba(244,237,225,0.92)',
            padding: '14px 40px 20px',
            borderRadius: 999,
            background: 'rgba(17,13,11,0.5)',
            border: '2px solid rgba(255,107,44,0.35)',
          }}
        >
          {kicker}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** Bottom caption + progress line + CTA that land while the 3D scene settles. */
const BottomOverlay: React.FC<{c: Harrek3DPalette; caption: string; cta: string; clipFrames: number}> = ({c, caption, cta, clipFrames}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const capStart = INTRO_FRAMES + Math.round(clipFrames * 0.34);
  const ctaStart = INTRO_FRAMES + Math.round(clipFrames * 0.71);
  const cap = interpolate(frame, [capStart, capStart + 20], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const bar = interpolate(frame, [capStart - 16, capStart - 16 + clipFrames], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const ctaPop = spring({frame: frame - ctaStart, fps, config: {damping: 13, stiffness: 140, mass: 0.7}});
  const glow = interpolate(frame, [ctaStart, ctaStart + 30, INTRO_FRAMES + clipFrames], [0, 1, 0.75], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  if (frame < capStart) return null;

  return (
    <AbsoluteFill>
      {/* warm scrim so the type stays readable over the 3D floor */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 620,
          opacity: cap,
          background: `linear-gradient(180deg, rgba(11,9,8,0) 0%, rgba(11,9,8,0.72) 46%, rgba(11,9,8,0.94) 100%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 80,
          right: 80,
          bottom: 76,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 30,
        }}
      >
        <div
          style={{
            opacity: cap,
            transform: `translateY(${(1 - cap) * 30}px)`,
            textAlign: 'center',
            fontFamily: 'HarrekCairo, Tajawal, sans-serif',
            direction: isRtl(caption) ? 'rtl' : 'ltr',
          }}
        >
          <div style={{fontWeight: 900, fontSize: 52, color: c.cream, lineHeight: 1.25}}>
            {caption}
          </div>
          <div
            style={{
              margin: '20px auto 0',
              height: 6,
              width: 280,
              borderRadius: 99,
              overflow: 'hidden',
              background: 'rgba(244,237,225,0.14)',
            }}
          >
            <div
              style={{
                height: '100%',
                width: `${bar * 100}%`,
                borderRadius: 99,
                background: `linear-gradient(90deg, ${c.hero}, ${c.gold})`,
              }}
            />
          </div>
        </div>
        {frame >= ctaStart ? (
          <div
            style={{
              opacity: Math.min(1, ctaPop * 1.4),
              transform: `scale(${0.7 + ctaPop * 0.3})`,
              padding: '24px 60px 30px',
              borderRadius: 999,
              background: `linear-gradient(135deg, ${c.hero} 0%, ${c.accent} 70%, #8f3219 100%)`,
              color: '#160C07',
              fontFamily: 'HarrekCairo, Tajawal, sans-serif',
              fontWeight: 900,
              fontSize: 50,
              lineHeight: 1,
              boxShadow: `0 0 ${50 * glow}px ${c.hero}8c, 0 18px 40px rgba(0,0,0,0.5)`,
            }}
          >
            {cta}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export const Harrek3D: React.FC<Harrek3DProps> = ({intro, clip, clipSeconds, title, kicker, caption, cta, palette}) => {
  useCairo();
  const c = {...FALLBACK, ...(palette || {})};
  const clipFrames = Math.round((Number(clipSeconds) || 8) * FPS);
  return (
    <AbsoluteFill style={{backgroundColor: c.bg}}>
      {/* Layer 1: HyperFrames intro (title card built in HTML + GSAP) */}
      <Sequence from={0} durationInFrames={INTRO_FRAMES} premountFor={INTRO_FRAMES}>
        <OffthreadVideo src={staticFile(intro)} muted style={{width: '100%', height: '100%'}} />
      </Sequence>

      {/* Layer 2: Blender 3D clip rendered on the CPU runner */}
      <Sequence from={INTRO_FRAMES} durationInFrames={clipFrames} premountFor={FPS}>
        <OffthreadVideo src={staticFile(clip)} muted style={{width: '100%', height: '100%'}} />
      </Sequence>

      {/* Layer 3: Remotion overlays + transition */}
      <CutFlash c={c} />
      <TopBrand c={c} />
      <HeroTitle c={c} title={title} kicker={kicker} />
      <BottomOverlay c={c} caption={caption} cta={cta} clipFrames={clipFrames} />
    </AbsoluteFill>
  );
};
