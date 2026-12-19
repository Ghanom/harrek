import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {fontCss, useHarrekFonts} from './components';
import {Cards3D} from './templates/Cards3D';
import {FeatureGrid} from './templates/FeatureGrid';
import {StatCounter} from './templates/StatCounter';
import {ResultCTA} from './templates/ResultCTA';
import type {Colors, SceneData} from './types';

export type SceneProps = SceneData & {
  width: number;
  height: number;
  fps: number;
};

/** Dispatches one storyboard scene to its Remotion template. */
export const Scene: React.FC<SceneProps> = (props) => {
  useHarrekFonts();
  const {width, height} = useVideoConfig();
  const u = Math.min(width / 1080, height / 1350);
  const colors: Colors = props.colors || {bg: '#060913', primary: '#22D3EE', secondary: '#8B5CF6', accent: '#FB923C'};
  const brand = props.brand || {name: 'حرّك', handle: '@harrek.motion'};
  const tplProps = {scene: props, colors, brand, u, width, height};
  let body: React.ReactNode;
  switch (props.template) {
    case 'cards_3d':
      body = <Cards3D {...tplProps} />;
      break;
    case 'feature_grid':
      body = <FeatureGrid {...tplProps} />;
      break;
    case 'stat_counter':
      body = <StatCounter {...tplProps} />;
      break;
    case 'result_cta':
    default:
      body = props.template === 'result_cta' ? <ResultCTA {...tplProps} /> : <Cards3D {...tplProps} />;
      break;
  }
  return (
    <AbsoluteFill style={{background: colors.bg}}>
      <style dangerouslySetInnerHTML={{__html: fontCss()}} />
      {body}
    </AbsoluteFill>
  );
};
