import { memo, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pause, Play } from 'lucide-react';
import './OrbitScene.css';

// Geometry is generated once. Moving layers are composited independently.
function panorama() {
  let seed = 4813;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const stars = Array.from({ length: 170 }, () => {
    const x = Math.floor(random() * 1150);
    const y = Math.floor(random() * 145);
    return 'M' + x + ' ' + y + 'h' + (random() < .86 ? 1.1 : 2);
  }).join('');
  const layers = [0, 1, 2].map(layer => {
    let blocks = '', lights = '', windows = '';
    for (let x = -60; x < 1180;) {
      const width = Math.floor(5 + random() * (10 + layer * 10));
      const y = Math.floor(163 + layer * 23 + 22 * Math.cos(x / 55) - random() * (27 + layer * 9));
      blocks += 'M' + x + ' ' + y + 'h' + width + 'V290H' + x + 'Z';
      if (random() > .45) blocks += 'M' + (x + 2) + ' ' + y + 'v-4h' + Math.floor(width / 2) + 'v4Z';
      if (random() > .7) blocks += 'M' + (x + 3) + ' ' + y + 'v-15h1v15Z';
      for (let row = y + 4; row < 245; row += 5) {
        for (let col = x + 2; col < x + width - 2; col += 5) {
          if (random() < .69) continue;
          const line = 'M' + col + ' ' + row + 'h' + (random() > .67 ? 3 : 1.6);
          if (random() < .3) lights += line;
          else windows += line;
        }
      }
      x += width + Math.floor(random() * 4);
    }
    return { blocks, lights, windows };
  });
  return { stars, layers };
}
const city = panorama();

export const OrbitScene = memo(function OrbitScene({ variant = 0 }: { variant?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scene = root.current;
    const host = scene?.parentElement;
    if (!host || !scene) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const move = (event: PointerEvent) => {
      if (reduce.matches || document.documentElement.dataset.reducedMotion === 'true' || event.pointerType === 'touch') return;
      const rect = host.getBoundingClientRect();
      scene.style.setProperty('--ox', ((event.clientX - rect.left) / rect.width - .5).toFixed(3));
      scene.style.setProperty('--oy', ((event.clientY - rect.top) / rect.height - .5).toFixed(3));
    };
    const reset = () => { scene.style.removeProperty('--ox'); scene.style.removeProperty('--oy'); };
    const stardust = (event: PointerEvent) => {
      if (event.button !== 0 || reduce.matches || document.documentElement.dataset.reducedMotion === 'true'
        || host.querySelector('.orbit-motion[aria-pressed=true]') || !(event.target instanceof Element)
        || event.target.closest('button, input, code, a')) return;
      const rect = host.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (x < rect.width * .45) return;
      for (let i = 0; i < 9; i++) {
        const spark = document.createElement('i');
        spark.className = 'orbit-spark';
        spark.style.left = x + 'px';
        spark.style.top = y + 'px';
        scene.append(spark);
        const theta = i * Math.PI * 2 / 9;
        const r = 35 + Math.random() * 55;
        const effect = spark.animate([
          { transform: 'scale(0)', opacity: 1 },
          { transform: 'translate(' + Math.cos(theta)*12 + 'px,' + Math.sin(theta)*12 + 'px) scale(1)', opacity: 1, offset: .17 },
          { transform: 'translate(' + Math.cos(theta)*r + 'px,' + Math.sin(theta)*r + 'px) rotate(125deg) scale(.4)', opacity: 0 },
        ], { duration: 650 + Math.random()*240, easing: 'ease-out' });
        effect.onfinish = effect.oncancel = () => spark.remove();
      }
    };
    host.addEventListener('pointerdown', stardust);
    const observer = new IntersectionObserver(([entry]) => scene.classList.toggle('orbit-offscreen', !entry.isIntersecting));
    observer.observe(scene);
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerleave', reset);
    return () => {
      observer.disconnect();
      host.removeEventListener('pointerdown', stardust);
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerleave', reset);
    };
  }, []);
  const paint = (key: string) => 'url(#' + id + key + ')';
  return <div aria-hidden="true" ref={root} className="orbit-scene" data-sky={variant % 3}>
    <svg className="orbit-landscape" viewBox="0 0 1100 250" preserveAspectRatio="xMaxYMid meet" fill="none">
      <defs>
        <linearGradient id={id+'sky'} x2="0" y2="1">
          <stop stopColor="#28206b"/><stop offset=".32" stopColor="#8556d9"/>
          <stop offset=".57" stopColor="#ff8397"/><stop offset=".74" stopColor="#ffd682"/><stop offset="1" stopColor="#d56193"/>
        </linearGradient>
        <radialGradient id={id+'flare'}>
          <stop stopColor="#fffac4"/><stop offset=".28" stopColor="#ffbe77" stopOpacity=".85"/>
          <stop offset="1" stopColor="#ff7682" stopOpacity="0"/>
        </radialGradient>
        <linearGradient id={id+'planet'} x1=".2" y1="1" x2=".7" y2="0">
          <stop stopColor="#fffbd4"/><stop offset=".3" stopColor="#ffce91"/>
          <stop offset=".66" stopColor="#ff8c9c"/><stop offset="1" stopColor="#bd62b6"/>
        </linearGradient>
        <linearGradient id={id+'ring'}>
          <stop stopColor="#ffa3a4" stopOpacity=".05"/><stop offset=".4" stopColor="#fff1ac"/>
          <stop offset=".8" stopColor="#fff9f0"/><stop offset="1" stopColor="#ffa1b4" stopOpacity=".3"/>
        </linearGradient>
        <linearGradient id={id+'trail'}><stop stopColor="white" stopOpacity="0"/><stop offset="1" stopColor="#fffadc"/></linearGradient>
        <clipPath id={id+'orb'}><circle r="64"/></clipPath>
        <path id={id+'star'} d="M0-6Q.6-.5 5 0Q.6.6 0 6Q-.6.6-5 0Q-.6-.5 0-6" fill="#fffbe0"/>
        <pattern id={id+'rail'} width="45" height="40" patternUnits="userSpaceOnUse"><path d="M1 0v40M0 0l45 40M45 0L0 40" stroke="#161536" strokeWidth="2"/></pattern>
        <g id={id+'car'}>
          <rect width="57" height="10" rx="1.5" fill="#191735"/><path d="M1 1h55" stroke="#ff936e"/>
          <path d="M3 5h51" strokeDasharray="4 2" stroke="#ffdb8f" strokeWidth="3"/>
        </g>
      </defs>
      <rect width="1100" height="250" fill={paint('sky')}/>
      <ellipse cx="764" cy="172" rx="340" ry="186" fill={paint('flare')}/>
      <path d={city.stars} stroke="#fff" opacity=".66"/>
      {[[538,53],[634,80],[875,34],[1032,60],[454,24],[600,16],[712,27],[961,91]].map(([x,y],i)=>
        <use key={x} href={'#'+id+'star'} x={x} y={y} className="orbit-twinkle" style={{animationDelay:-i*.58+'s'}}/>)}
      <g className="orbit-meteor" key={variant}><path d="M0 0h102" stroke={paint('trail')} strokeWidth="1.5"/><circle cx="102" r="1.5" fill="white"/></g>
      <g className="orbit-depth orbit-far">
        <g transform="translate(760 91) rotate(-17)">
          <ellipse rx="158" ry="17" stroke={paint('ring')} strokeWidth="3"/>
          <circle r="65" fill="#ffcaa8" opacity=".6"/>
          <circle r="64" fill={paint('planet')}/>
          <g clipPath={paint('orb')} stroke="#fff8cf">
            <path d="M-80-33h125m-78 6h87m-97 2h55m-68 14h65m-88 2h48m-5 3h82M-71 33h102M-50 40H6" opacity=".38"/>
            <path d="M-80-18H4m-65 12h42m-39 31h80" opacity=".16" strokeWidth="6"/>
          </g>
          <path d="M-157 0A157 17 0 0 0 157 0" stroke={paint('ring')} strokeWidth="5"/>
          <path d="M-174 0A174 22 0 0 0 174 0M-190 0A190 28 0 0 0 190 0" stroke={paint('ring')} opacity=".7"/>
          <circle cx="105" cy="14" r="4.5" fill="#ffe5bd"/>
        </g>
      </g>
      <g className="orbit-clouds" fill="#ffe5b8" opacity=".58">
        <path d="M408 96l118-5 14-5 21 2 18 5 58 3zm-22 9 142-4 39 3zm204 22 86-3 42-5 25 4 68 3zM887 96l60-5 53-5 26 4 96-2v8zm-108 41 135-7 22 4 84 2z"/>
        <path d="M602 103h95m-105 3h44m328-24h141m-123 20h48m-179 7h75m-51-2h43" stroke="#ffdbc7"/>
      </g>
      <path fill="#ac599c" d="M0 160l390-14 68 8 48-37 18 10 20-4 12 7 10-3 25 15 17-3 37 14 15-4 63 21 62-21 12 5 25-12 9 2 55-26 17 15 13-2 20 8 68-28 22 4 40-20 34 8 25-8v170H0Z"/>
      <path fill="#744798" d="M0 158l456-41 70 34 18-8 54 20 25-5 86 21 46-9 19 5 45-19 19 6 68-19 26 2 39-14 21 3 70-26 15 6 23-13v175H0Z"/>
      {city.layers.map(({blocks,lights,windows},i) =>
        <g key={i} className={'orbit-depth orbit-city-'+i}>
          <path d={blocks} fill={['#683e83','#392860','#211b46'][i]}/>
          <path d={windows} stroke={['#bd6e98','#875fbb','#655094'][i]}/>
          <path d={lights} stroke={i===0?'#ffac8c':'#ffd092'} className="orbit-windows" style={{animationDelay:-i*2+'s'}}/>
        </g>)}
      <g className="orbit-depth orbit-near">
        <g transform="translate(947 0)" stroke="#211838">
          <path d="M-31 218Q-6 164-3 87H3Q6 164 31 218M-6 93H6M0 91V49" strokeWidth="3"/>
          <path d="M-17 181l30-18-24-17 20-13-16-15 12-13-9-10M17 181l-30-18 24-17-20-13 16-15-12-13 9-10M-4 76h8M-5 82H5M0 49V26" strokeWidth="1.5"/>
          <path fill="#231b43" d="M-12 90h24l-2 9h-20zM-15 128h30l-2 8h-26z"/>
          <path d="M-10 92h20m-23 39h26M0 52v7m0 7v7" stroke="#ff876d" strokeWidth="2"/>
          <g className="orbit-beacon" stroke="none" fill="#fff4bf"><circle cy="27" r="6" opacity=".33"/><circle cy="27" r="2"/></g>
          {[0,1,2].map(n=><circle key={n} cy="27" r="8" stroke="#fff2c8" className="orbit-pulse" style={{animationDelay:n*.6+'s'}}/>)}
        </g>
        <path d="M-40 223H1150v6H-40zM-40 239H1150v22H-40z" fill="#15132e"/>
        <path d="M-40 229H1150V240H-40Z" fill={paint('rail')}/>
        <path d="M0 222H1100" stroke="#ff917a" opacity=".6"/>
        <g className="orbit-train">{[0,1,2,3,4].map(n=><use key={n} href={'#'+id+'car'} x={58*n} y="212"/>)}<path d="M289 212l13 8v2h-13Z" fill="#191735"/><path d="M299 220h12" stroke="#ffce8d"/></g>
        <path d="M1072 267V73m-17 12h34m-36 14h43M512 249v-85m-12 6h24" stroke="#15132e" strokeWidth="4"/>
        <path d="M1180 60Q882 254 512 170Q310 157 170 47M1176 84Q858 238 512 170M1086 85Q1034 142 934 184" stroke="#171435"/>
      </g>
    </svg>
    <div className="orbit-shade"/>
  </div>;
});

export function DashboardSky() {
  const { t } = useTranslation();
  const [sky, setSky] = useState(() => Number(localStorage.getItem('cockpit.orbit.sky')) || 0);
  return <>
    <OrbitScene variant={sky} />
    <div className="orbit-palette">
      {['sunset', 'polar', 'dawn'].map((name, index) => (
        <button key={name} title={t('nav.' + name)} aria-label={t('nav.' + name)} aria-pressed={sky === index}
          onClick={() => {
            setSky(index);
            localStorage.setItem('cockpit.orbit.sky', String(index));
          }} />
      ))}
    </div>
  </>;
}

export function OrbitClock() {
  const { i18n } = useTranslation();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(timer);
  }, []);
  const digits = now.toTimeString().slice(0,5);
  return <div className="orbit-clock">
    <time dateTime={digits}>{digits.split('').map((n,i)=><span key={i + n}>{n}</span>)}</time>
    <div>{now.toLocaleDateString(i18n.language,{month:'long',day:'numeric'})}<br/>
      {now.toLocaleDateString(i18n.language,{weekday:'long'})}</div>
  </div>;
}

export function OrbitMotion() {
  const { t } = useTranslation();
  const [paused, setPaused] = useState(() => localStorage.getItem('cockpit.orbit.paused') === '1');
  const label = t(paused ? 'nav.playScene' : 'nav.pauseScene');
  return <button className="orbit-motion" title={label} aria-label={label} aria-pressed={paused}
    onClick={() => {
      localStorage.setItem('cockpit.orbit.paused', paused ? '0' : '1');
      setPaused(!paused);
    }}>{paused ? <Play size={14} /> : <Pause size={14} />}</button>;
}
