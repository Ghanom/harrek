import React from 'react';
import {Composition} from 'remotion';
import {Harrek3D, Harrek3DProps} from './Harrek3D';
import {HarrekAd, HarrekAdProps, TOTAL_FRAMES} from './HarrekAd';

export const FPS = 24;
export const INTRO_FRAMES = 48; // 2 s HyperFrames intro

export const default3DProps: Harrek3DProps = {
  intro: 'hf-intro.mp4',
  clip: 'blender-clip.mp4',
  clipSeconds: 8,
  title: 'إشهار 3D',
  kicker: 'يتولّد من البرومبت',
  caption: 'ثلاثي الأبعاد والعناوين والحركة في مشهد واحد',
  cta: '',
  palette: {
    bg: '#0B0908',
    hero: '#FF6B2C',
    accent: '#C24A2A',
    cream: '#F4EDE1',
    gold: '#E8B45A',
  },
};

export const defaultAdProps: HarrekAdProps = {
  hook: 'hf-intro.mp4',
  statement: 'hf-statement.mp4',
  clip: 'blender-clip.mp4',
  title: 'قهوة ياسمين',
  cta: 'اطلبها اليوم',
  palette: {
    bg: '#0B0908',
    hero: '#FF6B2C',
    accent: '#C24A2A',
    cream: '#F4EDE1',
    gold: '#E8B45A',
  },
};

export const Harrek3DRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Harrek3D"
        component={Harrek3D}
        durationInFrames={INTRO_FRAMES + 192}
        fps={FPS}
        width={1080}
        height={1920}
        defaultProps={default3DProps}
        calculateMetadata={({props}) => {
          const cs = Math.max(3, Math.min(18, Number(props.clipSeconds) || 8));
          return {durationInFrames: INTRO_FRAMES + Math.round(cs * FPS)};
        }}
      />
      <Composition
        id="HarrekAd"
        component={HarrekAd}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={1080}
        height={1920}
        defaultProps={defaultAdProps}
      />
    </>
  );
};
