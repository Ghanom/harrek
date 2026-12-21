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
import {CLIP_FRAMES, FPS, INTRO_FRAMES} from './Root';

export type Harrek3DProps = {
  intro: string;
  clip: string;
};

const BG = '#0B0908';
const ORANGE = '#FF6B2C';
const GOLD = '#E8B45A';
const CLAY = '#C24A2A';
const CREAM = '#F4EDE1';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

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
const CutFlash: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame - (INTRO_FRAMES - 8);
  if (t < 0 || t > 26) return null;
  const peak = 10;
  const opacity = t <= peak ? (t / peak) * 0.85 : Math.max(0, 1 - (t - peak) / 16) * 0.85;
  return (
    <AbsoluteFill
      style={{
        opacity,
        background: `radial-gradient(900px 1100px at 50% 48%, rgba(255,214,170,0.95), ${ORANGE} 38%, rgba(194,74,42,0.55) 62%, rgba(11,9,8,0) 82%)`,
        mixBlendMode: 'screen',
      }}
    />
  );
};

/** Small brand chip in the top bar over the 3D scene. */
const TopBrand: React.FC = () => {
  const frame = useCurrentFrame();
  const start = INTRO_FRAMES + 6;
  const p = interpolate(frame, [start, start + 18], [0, 1], clamp);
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
          lineHeight: 1,
          color: CREAM,
          boxShadow: '0 12px 44px rgba(0,0,0,0.45)',
        }}
      >
        <span
          style={{
            width: 15,
            height: 15,
            borderRadius: 999,
            background: ORANGE,
            boxShadow: `0 0 20px ${ORANGE}`,
          }}
        />
        <span style={{paddingBottom: 6}}>حرّك</span>
        <span
          style={{
            fontSize: 22,
            letterSpacing: 4,
            color: GOLD,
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
const HeroTitle: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const start = INTRO_FRAMES + 14;
  if (frame < start) return null;
  const pop = spring({frame: frame - start, fps, config: {damping: 14, stiffness: 130, mass: 0.8}});
  const sub = interpolate(frame, [start + 16, start + 36], [0, 1], clamp);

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
        }}
      >
        <div
          style={{
            fontWeight: 900,
            fontSize: 218,
            lineHeight: 1.05,
            letterSpacing: -2,
            opacity: Math.min(1, pop * 1.3),
            transform: `translateY(${(1 - pop) * 90}px) scale(${0.86 + pop * 0.14})`,
            background: `linear-gradient(180deg, ${CREAM} 30%, ${GOLD} 100%)`,
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            color: 'transparent',
            filter: 'drop-shadow(0 14px 48px rgba(0,0,0,0.65)) drop-shadow(0 0 42px rgba(255,107,44,0.35))',
            paddingBottom: 24,
          }}
        >
          إشهار 3D
        </div>
        <div
          style={{
            marginTop: 22,
            opacity: sub,
            transform: `translateY(${(1 - sub) * 26}px)`,
            fontWeight: 700,
            fontSize: 54,
            color: 'rgba(244,237,225,0.92)',
            padding: '14px 40px 20px',
            borderRadius: 999,
            background: 'rgba(17,13,11,0.5)',
            border: '2px solid rgba(255,107,44,0.35)',
          }}
        >
          يتولّد من البرومبت
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** Bottom caption + progress line + CTA that land while the 3D scene settles. */
const BottomOverlay: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const capStart = INTRO_FRAMES + 66;
  const ctaStart = INTRO_FRAMES + 136;
  const cap = interpolate(frame, [capStart, capStart + 20], [0, 1], clamp);
  const bar = interpolate(frame, [capStart - 16, capStart - 16 + CLIP_FRAMES], [0, 1], clamp);
  const cta = spring({frame: frame - ctaStart, fps, config: {damping: 13, stiffness: 140, mass: 0.7}});
  const glow = interpolate(frame, [ctaStart, ctaStart + 30, INTRO_FRAMES + CLIP_FRAMES], [0, 1, 0.75], clamp);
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
          }}
        >
          <div style={{fontWeight: 900, fontSize: 52, color: CREAM, lineHeight: 1.25}}>
            ثلاثي الأبعاد والعناوين والحركة في مشهد واحد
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
                background: `linear-gradient(90deg, ${ORANGE}, ${GOLD})`,
              }}
            />
          </div>
        </div>
        {frame >= ctaStart ? (
          <div
            style={{
              opacity: Math.min(1, cta * 1.4),
              transform: `scale(${0.7 + cta * 0.3})`,
              padding: '24px 60px 30px',
              borderRadius: 999,
              background: `linear-gradient(135deg, ${ORANGE} 0%, ${CLAY} 70%, #8f3219 100%)`,
              color: '#160C07',
              fontFamily: 'HarrekCairo, Tajawal, sans-serif',
              fontWeight: 900,
              fontSize: 50,
              lineHeight: 1,
              boxShadow: `0 0 ${50 * glow}px rgba(255,107,44,${0.55 * glow}), 0 18px 40px rgba(0,0,0,0.5)`,
            }}
          >
            جرّب حرّك دكا
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export const Harrek3D: React.FC<Harrek3DProps> = ({intro, clip}) => {
  useCairo();
  return (
    <AbsoluteFill style={{backgroundColor: BG}}>
      {/* Layer 1: HyperFrames intro (title card built in HTML + GSAP) */}
      <Sequence from={0} durationInFrames={INTRO_FRAMES} premountFor={INTRO_FRAMES}>
        <OffthreadVideo src={staticFile(intro)} muted style={{width: '100%', height: '100%'}} />
      </Sequence>

      {/* Layer 2: Blender 3D clip rendered on the CPU runner */}
      <Sequence from={INTRO_FRAMES} durationInFrames={CLIP_FRAMES} premountFor={FPS}>
        <OffthreadVideo src={staticFile(clip)} muted style={{width: '100%', height: '100%'}} />
      </Sequence>

      {/* Layer 3: Remotion overlays + transition */}
      <CutFlash />
      <TopBrand />
      <HeroTitle />
      <BottomOverlay />
    </AbsoluteFill>
  );
};
