import React from 'react';
import {Composition} from 'remotion';
import {Scene, SceneProps} from './Scene';
import {AlgeriaTunisia} from './AlgeriaTunisia';
import {AIProgress} from './AIProgress';

const defaultProps: SceneProps = {
  id: 'preview',
  template: 'result_cta',
  duration: 4,
  width: 1080,
  height: 1920,
  fps: 30,
  headline: 'الفكرة تاعك… تولي فيديو.',
  subtext: 'اكتب الوصف، وخلّي الباقي على حرّك.',
  badge: 'ابدأ الآن',
  items: ['وصف واحد إلى Storyboard', 'HyperFrames + Remotion', 'صوت عربي وسابتايتل', 'فحص ذاتي قبل التسليم'],
  number: 10,
  prefix: '',
  suffix: 'x',
  cta: '',
  style: 'tech-neon',
  colors: {bg: '#0B0908', primary: '#FF6B2C', secondary: '#E8B45A', accent: '#C24A2A'},
  brand: {name: 'حرّك', nameEn: 'Harrek', handle: '@harrek.motion', tagline: 'Motion Graphics بالكود'},
  index: 0,
  total: 1,
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
    <Composition
      id="Scene"
      component={Scene}
      durationInFrames={120}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={defaultProps}
      calculateMetadata={({props}) => {
        const p = props as SceneProps;
        return {
          durationInFrames: Math.max(30, Math.round(p.duration * p.fps)),
          fps: p.fps,
          width: p.width,
          height: p.height,
        };
      }}
    />
    <Composition
      id="AlgeriaTunisia"
      component={AlgeriaTunisia}
      durationInFrames={300}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={{}}
    />
    <Composition
      id="AIProgress"
      component={AIProgress}
      durationInFrames={900}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={{}}
    />
    </>
  );
};
