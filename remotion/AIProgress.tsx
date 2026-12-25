import React from 'react';
import {AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig, interpolate, spring} from 'remotion';
import {useHarrekFonts, fontCss} from './components';

const C = {
  charcoal: '#0B0D12',
  charcoal2: '#141821',
  gold: '#D4AF37',
  gold2: '#E8B45A',
  orange: '#FB923C',
  olive: '#7A8F3A',
  cream: '#F5E6C8',
};

const LTR: React.CSSProperties = {direction: 'ltr', unicodeBidi: 'isolate'};

const SceneWrap: React.FC<{children: React.ReactNode; opacity: number; u: number}> = ({children, opacity, u}) => (
  <AbsoluteFill style={{opacity, pointerEvents: 'none'}}>{children}</AbsoluteFill>
);

// ---------- Scene 1: 2023 الانفجار ----------
const Scene1: React.FC<{local: number; u: number; width: number; height: number}> = ({local, u, width, height}) => {
  const chatIn = spring({frame: local, fps: 30, config: {damping: 14, mass: 0.7}});
  const typeProgress = interpolate(local, [18, 52], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const answerIn = spring({frame: local - 58, fps: 30, config: {damping: 14, mass: 0.7}});
  const msg = 'مرحبا، ما هو الذكاء الاصطناعي؟';
  const typed = msg.slice(0, Math.floor(msg.length * typeProgress));
  const sparks = Array.from({length: 14}, (_, i) => i);
  return (
    <AbsoluteFill style={{background: `radial-gradient(circle at 50% 40%, ${C.charcoal2}, ${C.charcoal})`}}>
      <div style={{position: 'absolute', top: 150 * u, left: 0, right: 0, textAlign: 'center'}}>
        <div style={{fontSize: 74 * u, fontWeight: 900, color: C.gold, textShadow: `0 6px 30px ${C.gold}55`}}>2023: الانفجار</div>
        <div style={{marginTop: 14 * u, fontSize: 34 * u, fontWeight: 700, color: C.cream}}>الذكاء الاصطناعي يدخل المحادثة</div>
      </div>
      {/* floating chat windows */}
      {sparks.map((i) => {
        const ang = (i / sparks.length) * Math.PI * 2;
        const r = 380 * u + (i % 3) * 40 * u;
        const x = width / 2 + Math.cos(ang + local * 0.012) * r;
        const y = height * 0.52 + Math.sin(ang + local * 0.012) * r * 0.5;
        const sz = 60 * u + (i % 4) * 12 * u;
        return <div key={i} style={{position: 'absolute', left: x - sz / 2, top: y - sz / 2, width: sz, height: sz * 0.55, borderRadius: 16 * u, background: `${C.gold}22`, border: `1.5px solid ${C.gold}55`, opacity: 0.55, transform: `rotate(${i * 13}deg)`}} />;
      })}
      {/* main chat card */}
      <div style={{position: 'absolute', left: width * 0.08, top: height * 0.34, width: width * 0.84, background: 'rgba(20,24,32,0.85)', borderRadius: 28 * u, border: `2px solid ${C.gold}66`, padding: 28 * u, boxShadow: `0 20px 60px rgba(0,0,0,0.6)`, transform: `translateY(${(1 - chatIn) * 40 * u}px) scale(${0.92 + 0.08 * chatIn})`, opacity: chatIn}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 14 * u, marginBottom: 18 * u}}>
          <div style={{width: 46 * u, height: 46 * u, borderRadius: '50%', background: `linear-gradient(135deg, ${C.gold}, ${C.orange})`}} />
          <div style={{fontSize: 30 * u, fontWeight: 900, color: C.cream}}>ChatGPT</div>
        </div>
        <div style={{background: `${C.charcoal}99`, borderRadius: 18 * u, padding: 18 * u, marginBottom: 14 * u, border: `1px solid ${C.gold}33`}}>
          <div style={{fontSize: 28 * u, color: C.cream, minHeight: 40 * u}}>{typed}<span style={{opacity: local % 20 < 10 ? 1 : 0, color: C.gold}}>|</span></div>
        </div>
        <div style={{background: `${C.olive}33`, borderRadius: 18 * u, padding: 18 * u, border: `1px solid ${C.olive}66`, opacity: answerIn, transform: `translateY(${(1 - answerIn) * 20 * u}px)`}}>
          <div style={{fontSize: 26 * u, color: C.cream, lineHeight: 1.4}}>الذكاء الاصطناعي يولي في يد الجميع. إجابة فورية، بأسلوب بشري، على أي سؤال.</div>
        </div>
      </div>
      {/* gold sparks */}
      {Array.from({length: 22}, (_, i) => {
        const x = (i * 97 + local * 3) % width;
        const y = (i * 53 + local * 2) % (height * 0.9);
        return <div key={i} style={{position: 'absolute', left: x, top: y, width: 4 * u, height: 4 * u, borderRadius: '50%', background: C.gold, boxShadow: `0 0 12px ${C.gold}`, opacity: 0.7}} />;
      })}
      <div style={{position: 'absolute', bottom: 230 * u, left: 0, right: 0, textAlign: 'center', opacity: interpolate(local, [70, 90], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>
        <div style={{display: 'inline-block', padding: `${12 * u}px ${30 * u}px`, borderRadius: 999, background: `${C.gold}22`, border: `2px solid ${C.gold}`, fontSize: 30 * u, fontWeight: 900, color: C.gold}}><span style={LTR}>ChatGPT</span> يصل للملايين</div>
      </div>
      <div style={{position: 'absolute', bottom: 160 * u, left: 0, right: 0, textAlign: 'center', opacity: interpolate(local, [80, 100], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>
        <div style={{fontSize: 26 * u, fontWeight: 700, color: C.cream}}>الذكاء الاصطناعي يولي في يد الجميع</div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- Scene 2: 2024 من النص إلى الصورة والفيديو ----------
const Scene2: React.FC<{local: number; u: number; width: number; height: number}> = ({local, u, width, height}) => {
  const imgCount = 6;
  return (
    <AbsoluteFill style={{background: `radial-gradient(circle at 50% 40%, ${C.charcoal2}, ${C.charcoal})`}}>
      <div style={{position: 'absolute', top: 150 * u, left: 0, right: 0, textAlign: 'center'}}>
        <div style={{fontSize: 62 * u, fontWeight: 900, color: C.gold}}>2024: من النص إلى الصورة والفيديو</div>
        <div style={{marginTop: 14 * u, fontSize: 30 * u, fontWeight: 700, color: C.cream}}>برومبت واحد، عالم كامل</div>
      </div>
      {/* prompt bar */}
      <div style={{position: 'absolute', left: width * 0.08, top: height * 0.26, width: width * 0.84, background: 'rgba(20,24,32,0.85)', borderRadius: 20 * u, border: `2px solid ${C.orange}66`, padding: 20 * u}}>
        <div style={{fontSize: 26 * u, color: C.gold, fontWeight: 900, marginBottom: 8 * u}}>Prompt</div>
        <div style={{fontSize: 26 * u, color: C.cream, lineHeight: 1.4}}>«صحراء ذهبية عند غروب، رجل يركض، سينمائي»</div>
      </div>
      {/* image rectangles opening one after another */}
      <div style={{position: 'absolute', left: width * 0.06, top: height * 0.42, width: width * 0.88, display: 'flex', flexWrap: 'wrap', gap: 14 * u, justifyContent: 'center'}}>
        {Array.from({length: imgCount}, (_, i) => {
          const delay = 20 + i * 12;
          const s = spring({frame: local - delay, fps: 30, config: {damping: 12, mass: 0.6}});
          const w = 150 * u;
          const h = 110 * u;
          const colors = [C.gold, C.orange, C.olive, C.gold2, C.orange, C.olive];
          return (
            <div key={i} style={{width: w, height: h, borderRadius: 14 * u, background: `linear-gradient(135deg, ${colors[i]}55, ${C.charcoal2})`, border: `2px solid ${colors[i]}88`, opacity: s, transform: `scale(${0.6 + 0.4 * s}) rotate(${(i % 2 === 0 ? -1 : 1) * (1 - s) * 8}deg)`, boxShadow: `0 8px 24px rgba(0,0,0,0.5)`, overflow: 'hidden', position: 'relative'}}>
              <div style={{position: 'absolute', inset: 0, background: `radial-gradient(circle at 30% 30%, ${colors[i]}44, transparent 70%)`}} />
              <div style={{position: 'absolute', bottom: 6 * u, right: 8 * u, fontSize: 18 * u, fontWeight: 900, color: colors[i]}}>img {i + 1}</div>
            </div>
          );
        })}
      </div>
      {/* video preview strip */}
      <div style={{position: 'absolute', left: width * 0.12, top: height * 0.78, width: width * 0.76, height: 120 * u, borderRadius: 18 * u, background: `linear-gradient(90deg, ${C.charcoal2}, ${C.gold}33, ${C.orange}33, ${C.charcoal2})`, border: `2px solid ${C.gold}55`, overflow: 'hidden', opacity: interpolate(local, [90, 110], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>
        <div style={{position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: 52 * u, height: 52 * u, borderRadius: '50%', background: C.gold, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24 * u, color: C.charcoal, fontWeight: 900}}>▶</div>
        <div style={{position: 'absolute', bottom: 8 * u, left: 16 * u, fontSize: 20 * u, color: C.cream, fontWeight: 700}}>فيديو 4 ثوان</div>
      </div>
      <div style={{position: 'absolute', bottom: 200 * u, left: 0, right: 0, textAlign: 'center', opacity: interpolate(local, [100, 120], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>
        <div style={{display: 'inline-block', padding: `${10 * u}px ${26 * u}px`, borderRadius: 999, background: `${C.orange}22`, border: `2px solid ${C.orange}`, fontSize: 28 * u, fontWeight: 900, color: C.orange, marginLeft: 12 * u}}>الصور تولّد من كلمة</div>
        <div style={{display: 'inline-block', padding: `${10 * u}px ${26 * u}px`, borderRadius: 999, background: `${C.gold}22`, border: `2px solid ${C.gold}`, fontSize: 28 * u, fontWeight: 900, color: C.gold, marginTop: 10 * u}}>الفيديو يولي ممكن</div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- Scene 3: 2025 الوكلاء ----------
const Scene3: React.FC<{local: number; u: number; width: number; height: number}> = ({local, u, width, height}) => {
  const nodes = [
    {x: 0.5, y: 0.42, label: 'وكيل', color: C.gold},
    {x: 0.22, y: 0.30, label: 'بحث', color: C.orange},
    {x: 0.78, y: 0.30, label: 'كود', color: C.olive},
    {x: 0.22, y: 0.62, label: 'ملفات', color: C.olive},
    {x: 0.78, y: 0.62, label: 'تقرير', color: C.orange},
  ];
  const edges = [[0,1],[0,2],[0,3],[0,4],[1,3],[2,4]];
  return (
    <AbsoluteFill style={{background: `radial-gradient(circle at 50% 40%, ${C.charcoal2}, ${C.charcoal})`}}>
      <div style={{position: 'absolute', top: 150 * u, left: 0, right: 0, textAlign: 'center'}}>
        <div style={{fontSize: 62 * u, fontWeight: 900, color: C.gold}}>2025: الوكلاء</div>
        <div style={{marginTop: 14 * u, fontSize: 30 * u, fontWeight: 700, color: C.cream}}>الذكاء يخدم وحده</div>
      </div>
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        {edges.map(([a,b], i) => {
          const na = nodes[a], nb = nodes[b];
          const x1 = na.x * width, y1 = na.y * height;
          const x2 = nb.x * width, y2 = nb.y * height;
          const dash = 12 * u;
          const off = (local * 2 + i * 20) % (dash * 4);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={C.gold} strokeWidth={2.5 * u} strokeDasharray={`${dash} ${dash}`} strokeDashoffset={-off} opacity={0.7} />;
        })}
        {/* moving light dots */}
        {edges.map(([a,b], i) => {
          const na = nodes[a], nb = nodes[b];
          const t = ((local + i * 15) % 60) / 60;
          const x = na.x * width + (nb.x - na.x) * width * t;
          const y = na.y * height + (nb.y - na.y) * height * t;
          return <circle key={`d${i}`} cx={x} cy={y} r={5 * u} fill={C.orange} opacity={0.9} />;
        })}
      </svg>
      {nodes.map((n, i) => {
        const s = spring({frame: local - i * 8, fps: 30, config: {damping: 12, mass: 0.6}});
        const sz = 96 * u;
        return (
          <div key={i} style={{position: 'absolute', left: n.x * width - sz / 2, top: n.y * height - sz / 2, width: sz, height: sz, borderRadius: '50%', background: `radial-gradient(circle at 35% 35%, ${n.color}, ${C.charcoal2})`, border: `3px solid ${n.color}`, boxShadow: `0 0 30px ${n.color}66`, opacity: s, transform: `scale(${0.5 + 0.5 * s})`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
            <div style={{fontSize: 22 * u, fontWeight: 900, color: C.cream, textAlign: 'center', lineHeight: 1.1}}>{n.label}</div>
          </div>
        );
      })}
      {/* task chips */}
      <div style={{position: 'absolute', left: width * 0.06, top: height * 0.78, width: width * 0.88, display: 'flex', justifyContent: 'space-between', gap: 12 * u, opacity: interpolate(local, [60, 80], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>
        {['يبحث', 'يكتب كود', 'يرتب ملفات'].map((t, i) => (
          <div key={i} style={{flex: 1, textAlign: 'center', padding: `${14 * u}px ${10 * u}px`, borderRadius: 16 * u, background: `${[C.gold, C.orange, C.olive][i]}22`, border: `2px solid ${[C.gold, C.orange, C.olive][i]}`, fontSize: 26 * u, fontWeight: 900, color: [C.gold, C.orange, C.olive][i]}}>{t}</div>
        ))}
      </div>
      <div style={{position: 'absolute', bottom: 200 * u, left: 0, right: 0, textAlign: 'center', opacity: interpolate(local, [90, 110], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>
        <div style={{display: 'inline-block', padding: `${10 * u}px ${26 * u}px`, borderRadius: 999, background: `${C.olive}22`, border: `2px solid ${C.olive}`, fontSize: 28 * u, fontWeight: 900, color: C.olive, marginLeft: 12 * u}}>الذكاء الاصطناعي يخدم وحده</div>
        <div style={{display: 'inline-block', padding: `${10 * u}px ${26 * u}px`, borderRadius: 999, background: `${C.gold}22`, border: `2px solid ${C.gold}`, fontSize: 28 * u, fontWeight: 900, color: C.gold, marginTop: 10 * u}}>وكلاء ينجزو مهام كاملة</div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- Scene 4: 2026 الذكاء في كل مكان ----------
const Scene4: React.FC<{local: number; u: number; width: number; height: number}> = ({local, u, width, height}) => {
  const items = [
    {label: 'هاتف', x: 0.18, y: 0.28, icon: '📱', color: C.gold},
    {label: 'سيارة', x: 0.82, y: 0.28, icon: '🚗', color: C.orange},
    {label: 'مستشفى', x: 0.18, y: 0.72, icon: '🏥', color: C.olive},
    {label: 'مصنع', x: 0.82, y: 0.72, icon: '🏭', color: C.gold2},
    {label: 'استوديو', x: 0.50, y: 0.18, icon: '🎬', color: C.orange},
  ];
  return (
    <AbsoluteFill style={{background: `radial-gradient(circle at 50% 40%, ${C.charcoal2}, ${C.charcoal})`}}>
      <div style={{position: 'absolute', top: 150 * u, left: 0, right: 0, textAlign: 'center'}}>
        <div style={{fontSize: 62 * u, fontWeight: 900, color: C.gold}}>2026: الذكاء في كل مكان</div>
        <div style={{marginTop: 14 * u, fontSize: 30 * u, fontWeight: 700, color: C.cream}}>أداة → شريك</div>
      </div>
      <svg width={width} height={height} style={{position: 'absolute', inset: 0}}>
        {items.map((it, i) => {
          const cx = width * 0.5, cy = height * 0.5;
          const ix = it.x * width, iy = it.y * height;
          const t = ((local + i * 12) % 50) / 50;
          const dx = cx + (ix - cx) * t;
          const dy = cy + (iy - cy) * t;
          return <g key={i}>
            <line x1={cx} y1={cy} x2={ix} y2={iy} stroke={it.color} strokeWidth={2 * u} opacity={0.35} strokeDasharray={`${8 * u} ${8 * u}`} />
            <circle cx={dx} cy={dy} r={4 * u} fill={it.color} opacity={0.9} />
          </g>;
        })}
      </svg>
      {/* central heart */}
      <div style={{position: 'absolute', left: width * 0.5 - 80 * u, top: height * 0.5 - 80 * u, width: 160 * u, height: 160 * u, borderRadius: '50%', background: `radial-gradient(circle at 35% 35%, ${C.gold}, ${C.orange})`, boxShadow: `0 0 60px ${C.gold}88`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 70 * u}}>
        🧠
      </div>
      <div style={{position: 'absolute', left: width * 0.5 - 90 * u, top: height * 0.5 + 95 * u, width: 180 * u, textAlign: 'center', fontSize: 24 * u, fontWeight: 900, color: C.gold}}>قلب ذكي</div>
      {items.map((it, i) => {
        const s = spring({frame: local - i * 6, fps: 30, config: {damping: 12, mass: 0.6}});
        const sz = 110 * u;
        return (
          <div key={i} style={{position: 'absolute', left: it.x * width - sz / 2, top: it.y * height - sz / 2, width: sz, height: sz, borderRadius: 20 * u, background: `${it.color}22`, border: `2.5px solid ${it.color}`, boxShadow: `0 0 24px ${it.color}55`, opacity: s, transform: `scale(${0.5 + 0.5 * s})`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 * u}}>
            <div style={{fontSize: 40 * u}}>{it.icon}</div>
            <div style={{fontSize: 22 * u, fontWeight: 900, color: it.color}}>{it.label}</div>
          </div>
        );
      })}
      <div style={{position: 'absolute', bottom: 200 * u, left: 0, right: 0, textAlign: 'center', opacity: interpolate(local, [80, 100], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>
        <div style={{display: 'inline-block', padding: `${10 * u}px ${26 * u}px`, borderRadius: 999, background: `${C.gold}22`, border: `2px solid ${C.gold}`, fontSize: 28 * u, fontWeight: 900, color: C.gold, marginLeft: 12 * u}}>الذكاء يدخل كل مجال</div>
        <div style={{display: 'inline-block', padding: `${10 * u}px ${26 * u}px`, borderRadius: 999, background: `${C.orange}22`, border: `2px solid ${C.orange}`, fontSize: 28 * u, fontWeight: 900, color: C.orange, marginTop: 10 * u}}>من أداة إلى شريك عمل</div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- Scene 5: ختام ----------
const Scene5: React.FC<{local: number; u: number; width: number; height: number}> = ({local, u, width, height}) => {
  const n = interpolate(local, [0, 60], [2023, 2026], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const yearInt = Math.round(n);
  const logoIn = spring({frame: local - 70, fps: 30, config: {damping: 14, mass: 0.7}});
  return (
    <AbsoluteFill style={{background: `radial-gradient(circle at 50% 40%, ${C.charcoal2}, ${C.charcoal})`}}>
      <div style={{position: 'absolute', top: height * 0.22, left: 0, right: 0, textAlign: 'center'}}>
        <div style={{fontSize: 58 * u, fontWeight: 900, color: C.cream, marginBottom: 18 * u}}>2023 ← 2026</div>
        <div style={{fontSize: 150 * u, fontWeight: 900, color: C.gold, textShadow: `0 0 60px ${C.gold}88`, lineHeight: 1, ...LTR}}>{yearInt}</div>
        <div style={{marginTop: 24 * u, fontSize: 34 * u, fontWeight: 700, color: C.cream}}>ثلاث سنوات. تحول كامل.</div>
      </div>
      {/* animated particles */}
      {Array.from({length: 30}, (_, i) => {
        const ang = (i / 30) * Math.PI * 2;
        const r = 260 * u + (i % 5) * 30 * u;
        const x = width / 2 + Math.cos(ang + local * 0.04) * r;
        const y = height * 0.5 + Math.sin(ang + local * 0.04) * r * 0.6;
        return <div key={i} style={{position: 'absolute', left: x, top: y, width: 6 * u, height: 6 * u, borderRadius: '50%', background: i % 2 === 0 ? C.gold : C.orange, boxShadow: `0 0 14px ${i % 2 === 0 ? C.gold : C.orange}`, opacity: 0.7}} />;
      })}
      <div style={{position: 'absolute', top: 60 * u, left: 0, right: 0, textAlign: 'center', opacity: logoIn, transform: `translateY(${(1 - logoIn) * -20 * u}px)`}}>
        <div style={{display: 'inline-flex', alignItems: 'center', gap: 14 * u, padding: `${12 * u}px ${28 * u}px`, borderRadius: 999, background: 'rgba(255,255,255,0.06)', border: `2px solid ${C.gold}66`}}>
          <div style={{width: 34 * u, height: 34 * u, borderRadius: 9 * u, background: `linear-gradient(135deg, ${C.gold}, ${C.orange})`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Cairo, monospace', fontWeight: 900, fontSize: 16 * u, color: C.charcoal, ...LTR}}>&lt;/&gt;</div>
          <div style={{fontSize: 26 * u, fontWeight: 900, color: C.gold}}>كاسو</div>
        </div>
      </div>
      <div style={{position: 'absolute', bottom: 230 * u, left: 0, right: 0, textAlign: 'center', opacity: interpolate(local, [75, 95], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>
        <div style={{fontSize: 40 * u, fontWeight: 900, color: C.gold, textShadow: `0 4px 20px ${C.gold}55`}}>المستقبل يتكتب بالبرومبت</div>
      </div>
      <div style={{position: 'absolute', bottom: 160 * u, left: 0, right: 0, textAlign: 'center', opacity: interpolate(local, [85, 105], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}}>
        <div style={{fontSize: 26 * u, fontWeight: 700, color: C.cream}}>من 2023 إلى 2026، تغير كل شيء</div>
      </div>
    </AbsoluteFill>
  );
};

export const AIProgress: React.FC = () => {
  useHarrekFonts();
  const frame = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();
  const u = Math.min(width / 1080, height / 1920);
  const sceneLen = 180;
  const sceneIdx = Math.min(4, Math.floor(frame / sceneLen));
  const local = frame - sceneIdx * sceneLen;
  const opacity = interpolate(local, [0, 8, 172, 180], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  // year badge (corner)
  const year = [2023, 2024, 2025, 2026, 2026][sceneIdx];
  const scenes = [Scene1, Scene2, Scene3, Scene4, Scene5];
  const SceneComp = scenes[sceneIdx];
  return (
    <AbsoluteFill style={{background: C.charcoal, fontFamily: 'Tajawal, Cairo, sans-serif'}}>
      <style dangerouslySetInnerHTML={{__html: fontCss()}} />
      <Audio src={staticFile('ai-voice.mp3')} />
      <AbsoluteFill style={{background: `radial-gradient(circle at 50% 40%, ${C.charcoal2}, ${C.charcoal})`, pointerEvents: 'none'}} />
      <SceneWrap opacity={opacity} u={u}>
        <SceneComp local={local} u={u} width={width} height={height} />
      </SceneWrap>
      {/* year counter badge (corner) */}
      <div style={{position: 'absolute', top: 56 * u, right: 56 * u, padding: `${10 * u}px ${24 * u}px`, borderRadius: 999, background: 'rgba(0,0,0,0.55)', border: `2px solid ${C.gold}`, fontSize: 30 * u, fontWeight: 900, color: C.gold, ...LTR, boxShadow: `0 0 20px ${C.gold}44`}}>
        {year}
      </div>
      {/* harrek tiny mark top-left */}
      <div style={{position: 'absolute', top: 60 * u, left: 56 * u, fontSize: 24 * u, fontWeight: 900, color: C.gold, opacity: 0.7}}>كاسو</div>
    </AbsoluteFill>
  );
};
