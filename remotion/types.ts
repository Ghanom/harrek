export type Colors = {bg: string; primary: string; secondary: string; accent: string};

export type SceneData = {
  id: string;
  template: string;
  duration: number;
  headline: string;
  subtext?: string;
  badge?: string;
  items?: string[];
  number?: number | null;
  prefix?: string;
  suffix?: string;
  cta?: string;
  style?: string;
  colors: Colors;
  brand: {name: string; nameEn?: string; handle: string; tagline?: string};
  index?: number;
  total?: number;
};

export type TplProps = {
  scene: SceneData;
  colors: Colors;
  brand: {name: string; nameEn?: string; handle: string; tagline?: string};
  u: number;
  width: number;
  height: number;
};
