import React from 'react';
import {Composition} from 'remotion';
import {Harrek3D, Harrek3DProps} from './Harrek3D';

export const FPS = 24;
export const INTRO_FRAMES = 48; // 2 s HyperFrames intro
export const CLIP_FRAMES = 192; // 8 s Blender clip

const defaultProps: Harrek3DProps = {
  intro: 'hf-intro.mp4',
  clip: 'blender-clip.mp4',
};

export const Harrek3DRoot: React.FC = () => {
  return (
    <Composition
      id="Harrek3D"
      component={Harrek3D}
      durationInFrames={INTRO_FRAMES + CLIP_FRAMES}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={defaultProps}
    />
  );
};
